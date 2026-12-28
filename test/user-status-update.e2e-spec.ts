import {
  ADMIN,
  CardRequestWorld,
  createCardRequestWorld,
  FileKind,
} from './support/card-request-world';
import { REQUEST_STATUSES } from 'src/request/request-statuses';

const TO_EMPLOYEE_CARD = [0, 1, 4, 7, 8, 9, 12];
const FILES: FileKind[] = [
  'photo',
  'govcard',
  'expfile',
  'reqFile',
  'envcard',
  'policeReport',
];

describe('A user updating their own Request Status (POST users/me/requests)', () => {
  let world: CardRequestWorld;

  beforeAll(async () => {
    world = await createCardRequestWorld();
  });
  afterAll(() => world.drop());
  beforeEach(() => world.start());
  afterEach(() => world.stop());

  const update = (
    signedInAs: number,
    { user = signedInAs, from = 12, to = 13 } = {},
  ) =>
    world.asUser(signedInAs).post('/users/me/requests').send({
      user,
      current_status: from,
      next_status: to,
      description: '',
    });

  const cardRequestOf = async (userId: number) => ({
    history: await world.prisma.requests.findMany({
      where: { userId },
      orderBy: { id: 'asc' },
    }),
    cards: await world.prisma.members.findMany({ where: { userId } }),
    files: await Promise.all(FILES.map((kind) => world.filesOf(userId, kind))),
  });

  const withCardAndFiles = async (history: number[]) => {
    const user = await world.createUser({ history });
    await world.giveMember(user, { qrcode: `qr-${user}`, is_active: false });
    for (const kind of FILES) {
      await world.giveFile(user, kind);
    }
    return user;
  };

  it('moves 12 → 13 with no approver', async () => {
    const user = await world.createUser({ history: TO_EMPLOYEE_CARD });

    const res = await update(user);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ userId: user, request_status: 13 });
    const { history } = await cardRequestOf(user);
    expect(history.map((entry) => entry.request_status)).toEqual([
      ...TO_EMPLOYEE_CARD,
      13,
    ]);
    expect(history.at(-1)?.approver).toBeNull();
  });

  it('moves 12 → 13 for a user whose id no admin has', async () => {
    const lastAdmin = Math.max(...Object.values(ADMIN));
    let user = 0;
    while (user <= lastAdmin) {
      user = await world.createUser({ history: TO_EMPLOYEE_CARD });
    }

    const res = await update(user);

    expect(res.status).toBe(201);
    expect(await world.historyOf(user)).toEqual([...TO_EMPLOYEE_CARD, 13]);
  });

  const statuses = Object.keys(REQUEST_STATUSES).map(Number);
  const otherMoves = statuses
    .filter((from) => from > 0)
    .flatMap((from) => [...statuses, 17].map((to) => [from, to]))
    .filter(([from, to]) => !(from === 12 && to === 13));

  it('refuses every other move with 400 and changes nothing', async () => {
    const accepted: number[][] = [];
    const changed: number[][] = [];
    for (const from of statuses.filter((s) => s > 0)) {
      const user = await withCardAndFiles([0, from]);
      const before = await cardRequestOf(user);
      for (const [, to] of otherMoves.filter(([f]) => f === from)) {
        const res = await update(user, { from, to });
        if (res.status !== 400) accepted.push([from, to, res.status]);
      }
      const after = await cardRequestOf(user);
      if (JSON.stringify(after) !== JSON.stringify(before)) {
        changed.push([from]);
      }
    }

    expect(accepted).toEqual([]);
    expect(changed).toEqual([]);
  });

  it('refuses a current_status that is not the latest with 400', async () => {
    const user = await withCardAndFiles([0, 1, 4]);
    const before = await cardRequestOf(user);

    const res = await update(user);

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ message: `user's status mismatched` });
    expect(await cardRequestOf(user)).toEqual(before);
  });

  it("refuses another user's card request with 403 and changes nothing", async () => {
    const user = await withCardAndFiles(TO_EMPLOYEE_CARD);
    const other = await withCardAndFiles(TO_EMPLOYEE_CARD);
    const before = [await cardRequestOf(user), await cardRequestOf(other)];

    const res = await update(user, { user: other });

    expect(res.status).toBe(403);
    expect([await cardRequestOf(user), await cardRequestOf(other)]).toEqual(
      before,
    );
  });

  it('refuses an unapproved user with 403', async () => {
    const user = await world.createUser({ history: TO_EMPLOYEE_CARD });
    await world.prisma.users.update({
      where: { id: user },
      data: { is_validate: false },
    });

    const res = await update(user);

    expect(res.status).toBe(403);
    expect(await world.historyOf(user)).toEqual(TO_EMPLOYEE_CARD);
  });
});
