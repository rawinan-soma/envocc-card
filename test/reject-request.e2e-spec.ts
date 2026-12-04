import { existsSync } from 'fs';
import {
  ADMIN,
  ORG,
  CardRequestWorld,
  createCardRequestWorld,
} from './support/card-request-world';

const ISSUED = [0, 1, 4, 7, 8, 9, 15];
const NOT_REJECTABLE =
  'a request can be rejected only at request status 1, 4 or 6';

describe('Reject request (POST admins/users/:userId/requests/reject)', () => {
  let world: CardRequestWorld;

  beforeAll(async () => {
    world = await createCardRequestWorld();
  });
  afterAll(() => world.drop());
  beforeEach(() => world.start());
  afterEach(() => world.stop());

  const reject = (userId: number, body: object, adminId: number = ADMIN.UNIT) =>
    world
      .asAdmin(adminId)
      .post(`/admins/users/${userId}/requests/reject`)
      .send(body);

  const entriesOf = (userId: number) =>
    world.prisma.requests.findMany({
      where: { userId },
      orderBy: [{ date_update: 'asc' }, { id: 'asc' }],
    });

  const membersOf = (userId: number) =>
    world.prisma.members.findMany({
      where: { userId },
      orderBy: { member_id: 'asc' },
    });

  // A card holder in a request of `requestType` at `status`.
  const inRequest = (
    status: number,
    requestType = 3,
    orgId: number = ORG.UNIT,
  ) =>
    world.createUser({
      orgId,
      requestType,
      history: [...ISSUED, ...[1, 4, 6].filter((s) => s < status), status],
    });

  describe('who can reject', () => {
    it.each([
      ['UNIT', ADMIN.UNIT],
      ['DEPARTMENT', ADMIN.DEPARTMENT],
      ['MINISTRY', ADMIN.MINISTRY],
    ])(
      'lets a %s admin holding the user reject a request',
      async (_, adminId) => {
        const user = await inRequest(4);

        const res = await reject(user, { current_status: 4 }, adminId);

        expect(res.status).toBe(201);
        expect((await world.historyOf(user)).at(-1)).toBe(16);
      },
    );

    it('refuses a PROVINCE admin with 403 and changes nothing', async () => {
      const user = await inRequest(4);

      const res = await reject(user, { current_status: 4 }, ADMIN.PROVINCE);

      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({
        message:
          'only UNIT, DEPARTMENT or MINISTRY admins can reject a request',
      });
      expect((await world.historyOf(user)).at(-1)).toBe(4);
    });

    it.each([
      ['in another department', ADMIN.OTHER_DEPARTMENT, ORG.UNIT],
      ['in an organization above the admin', ADMIN.UNIT, ORG.PROVINCE],
    ])(
      'refuses a user %s with 403 and changes nothing',
      async (_, adminId, orgId) => {
        const user = await inRequest(4, 3, orgId);

        const res = await reject(user, { current_status: 4 }, adminId);

        expect(res.status).toBe(403);
        expect(res.body).toMatchObject({
          message: 'user is outside your organization',
        });
        expect((await world.historyOf(user)).at(-1)).toBe(4);
      },
    );

    it('answers 404 for an unknown user and changes nothing', async () => {
      const user = await inRequest(4);
      const before = await world.historyOf(user);

      const res = await reject(9999, { current_status: 4 });

      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ message: 'user not found' });
      expect(await world.prisma.requests.count()).toBe(before.length);
    });
  });

  describe('a request of types 2–11 at 1, 4 or 6', () => {
    it.each([
      [1, 2],
      [1, 11],
      [4, 3],
      [4, 10],
      [6, 5],
      [6, 11],
    ])(
      'at %i of type %i appends a 16 entry with the type, approver and description',
      async (status, requestType) => {
        const user = await inRequest(status, requestType);

        const res = await reject(user, {
          current_status: status,
          description: 'เลือกหน่วยงานผิด',
        });

        expect(res.status).toBe(201);
        const expected = {
          userId: user,
          request_status: 16,
          request_type: requestType,
          approver: ADMIN.UNIT,
          description: 'เลือกหน่วยงานผิด',
        };
        expect(res.body).toMatchObject(expected);
        expect((await entriesOf(user)).at(-1)).toMatchObject(expected);
      },
    );

    it('keeps the history before it and needs no description', async () => {
      const user = await inRequest(6, 4);
      const before = await world.historyOf(user);

      const res = await reject(user, { current_status: 6 });

      expect(res.status).toBe(201);
      expect(await world.historyOf(user)).toEqual([...before, 16]);
    });

    it('sets an Old card that a type 2 request kept not valid, and Revert to 15 stays refused', async () => {
      const user = await world.createUser({ history: ISSUED });
      await world.giveMember(user, { member_no: 8, qrcode: '22223333' });
      world.setToday('2031-01-15');
      const qr = () =>
        world.anonymous().get('/common/qrcode?qrcode_number=22223333');
      const started = await world
        .asUser(user)
        .post('/users/me/card?requestType=2')
        .send({});
      expect(started.status).toBe(201);
      expect((await qr()).status).toBe(200);

      const res = await reject(user, { current_status: 1 });

      expect(res.status).toBe(201);
      expect(
        (await membersOf(user)).map((m) => [m.member_no, m.is_active]),
      ).toEqual([
        [8, false],
        [8, false],
      ]);
      expect((await qr()).status).toBe(400);
      const reverted = await world
        .asAdmin(ADMIN.MINISTRY)
        .post(`/admins/users/${user}/requests/revert`)
        .send({ current_status: 16, target_status: 15 });
      expect(reverted.status).toBe(400);
      expect((await world.historyOf(user)).at(-1)).toBe(16);
    });

    it('deletes no file and sets every card of the user not valid', async () => {
      const user = await inRequest(4, 3);
      const files = await Promise.all(
        (
          ['photo', 'govcard', 'expfile', 'reqFile', 'policeReport'] as const
        ).map((kind) => world.giveFile(user, kind)),
      );
      await world.giveMember(user, { member_no: 7, qrcode: '11112222' });
      const members = await membersOf(user);

      const res = await reject(user, { current_status: 4 });

      expect(res.status).toBe(201);
      for (const url of files) {
        expect(existsSync(url)).toBe(true);
      }
      expect(await world.filesOf(user, 'photo')).toEqual([{ url: files[0] }]);
      expect(await world.filesOf(user, 'govcard')).toEqual([{ url: files[1] }]);
      expect(await membersOf(user)).toEqual(
        members.map((m) => ({ ...m, is_active: false })),
      );
    });
  });

  describe('refused cases change nothing', () => {
    it.each([0, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16])(
      'refuses status %i with 400',
      async (status) => {
        const history = [...ISSUED.filter((s) => s < status), status];
        const user = await world.createUser({ history, requestType: 3 });

        const res = await reject(user, { current_status: status });

        expect(res.status).toBe(400);
        expect(res.body).toMatchObject({ message: NOT_REJECTABLE });
        expect(await world.historyOf(user)).toEqual(history);
      },
    );

    it.each([1, 4, 6])(
      'refuses a first-card request (type 1) at %i with 400',
      async (status) => {
        const history = [0, 1, 4, 6].filter((s) => s <= status);
        const user = await world.createUser({ history, requestType: 1 });

        const res = await reject(user, { current_status: status });

        expect(res.status).toBe(400);
        expect(res.body).toMatchObject({
          message:
            'only a request for a new card (Request Types 2–11) can be rejected',
        });
        expect(await world.historyOf(user)).toEqual(history);
      },
    );

    it('refuses a status the admin saw that is no longer current with 400', async () => {
      const user = await inRequest(4);
      const before = await world.historyOf(user);

      const res = await reject(user, { current_status: 1 });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        message: "user's status mismatched",
      });
      expect(await world.historyOf(user)).toEqual(before);
    });

    it('refuses a body without current_status with 400', async () => {
      const user = await inRequest(4);
      const before = await world.historyOf(user);

      const res = await reject(user, { description: 'x' });

      expect(res.status).toBe(400);
      expect(await world.historyOf(user)).toEqual(before);
    });
  });

  describe('after a reject', () => {
    // A card holder whose Old card ends on 2031-01-31 starts a type 3 request,
    // which an admin then rejects at 1.
    const rejectedCardHolder = async () => {
      const user = await world.createUser({ history: ISSUED });
      await world.giveMember(user, {
        member_no: 5,
        qrcode: '33334444',
        start_date: new Date('2026-02-01'),
        end_date: new Date('2031-01-31'),
      });
      const started = await world
        .asUser(user)
        .post('/users/me/card?requestType=3')
        .send({});
      expect(started.status).toBe(201);
      expect((await reject(user, { current_status: 1 })).status).toBe(201);
      return user;
    };

    // A type 11 request has to move the user to another organization.
    const startRequest = (userId: number, requestType: number) =>
      world
        .asUser(userId)
        .post(`/users/me/card?requestType=${requestType}`)
        .send(requestType === 11 ? { user: { orgId: ORG.DEPARTMENT } } : {});

    it.each([3, 4, 5, 6, 7, 8, 9, 10, 11])(
      'lets the user start a request of type %i from 16',
      async (requestType) => {
        const user = await rejectedCardHolder();

        const res = await startRequest(user, requestType);

        expect(res.status).toBe(201);
        expect(await world.historyOf(user)).toEqual([...ISSUED, 1, 16, 1]);
        expect((await entriesOf(user)).at(-1)).toMatchObject({
          request_status: 1,
          request_type: requestType,
        });
      },
    );

    it("still refuses type 2 more than 30 days before the Old card's end date", async () => {
      const user = await rejectedCardHolder();

      const res = await startRequest(user, 2);

      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({
        message:
          "a request of type 2 can be started only from 2031-01-01, 30 days before the card's end date",
      });
      expect(await world.historyOf(user)).toEqual([...ISSUED, 1, 16]);
    });

    it("lets the user start type 2 from 30 days before the Old card's end date", async () => {
      const user = await rejectedCardHolder();
      world.setToday('2031-01-01');

      const res = await startRequest(user, 2);

      expect(res.status).toBe(201);
      expect(await world.historyOf(user)).toEqual([...ISSUED, 1, 16, 1]);
    });
  });
});
