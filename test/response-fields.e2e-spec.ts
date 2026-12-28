import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import {
  ACCESS_SECRET,
  ADMIN,
  CardRequestWorld,
  createCardRequestWorld,
} from './support/card-request-world';

const ISSUED = [0, 1, 4, 7, 8, 9, 10, 11, 12, 13, 15];
const QRCODE = '11112222';
const PASSWORD = 'qr-password';
const INTERNAL = [
  'password',
  'hashedRefreshToken',
  'qrcode_pass',
  'qrcode_token',
];

const fieldsOf = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.flatMap(fieldsOf);
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, v]) => [key, ...fieldsOf(v)]);
};

const internalFieldsOf = (body: unknown) =>
  fieldsOf(body).filter((field) => INTERNAL.includes(field));

describe('Response fields', () => {
  let world: CardRequestWorld;
  let holder: number;

  beforeAll(async () => {
    world = await createCardRequestWorld();
  });
  afterAll(() => world.drop());
  beforeEach(async () => {
    await world.start();
    await world.prisma.admins.updateMany({
      data: { hashedRefreshToken: 'refresh' },
    });
    holder = await world.createUser({ history: ISSUED });
    await world.giveMember(holder, {
      member_no: 1,
      qrcode: QRCODE,
      qrcode_pass: await bcrypt.hash(PASSWORD, 4),
    });
    await world.prisma.users.updateMany({
      data: { hashedRefreshToken: 'refresh' },
    });
  });
  afterEach(() => world.stop());

  const validate = (body: object) =>
    world.anonymous().post('/common/qrcode/validate').send(body);

  const newToken = async (qrcode = QRCODE) => {
    const res = await validate({ qrcode, password: PASSWORD });
    expect(res.status).toBe(201);
    return (res.body as { token: string }).token;
  };

  const readCard = (query: string, userId = holder) =>
    world.anonymous().get(`/common/members/${userId}${query}`);

  describe('for an admin', () => {
    const lookups: [string, string][] = [
      ['id', `/admins/admins?id=${ADMIN.UNIT}`],
      ['username', `/admins/admins?username=admin${ADMIN.UNIT}`],
      ['email', `/admins/admins?email=admin${ADMIN.UNIT}@example.com`],
      ['list', '/admins/admins?pages=1'],
      ['me', '/admins/me'],
    ];

    const lookUp = async (path: string) => {
      const res = await world.asAdmin(ADMIN.UNIT).get(path);
      expect(res.status).toBe(200);
      const body = res.body as { data?: object[] };
      return body.data?.[0] ?? body;
    };

    it.each(lookups)(
      'an admin by %s has no internal field',
      async (_, path) => {
        const admin = await lookUp(path);

        expect(admin).toMatchObject({
          id: ADMIN.UNIT,
          username: `admin${ADMIN.UNIT}`,
          organization: { id: ADMIN.UNIT },
        });
        expect(internalFieldsOf(admin)).toEqual([]);
      },
    );

    it('an admin has the same fields however they are looked up', async () => {
      const [first, ...rest] = await Promise.all(
        lookups.map(([, path]) => lookUp(path)),
      );
      for (const other of rest) {
        expect(other).toEqual(first);
      }
    });

    it('a card and a deactivated card have no internal field', async () => {
      const admin = world.asAdmin(ADMIN.UNIT);
      const card = await admin.get(`/admins/members/${holder}`);
      const off = await admin.patch(`/admins/members/${holder}/deactivate`);

      expect(card.status).toBe(200);
      expect(off.status).toBe(200);
      expect(off.body).toMatchObject({ qrcode: QRCODE, is_active: false });
      expect(internalFieldsOf([card.body, off.body])).toEqual([]);
    });

    it('a user form and a deleted user have no internal field', async () => {
      const admin = world.asAdmin(ADMIN.MINISTRY);
      const form = await admin.get(`/admins/users/${holder}/requests/form`);
      const gone = await admin.delete(`/admins/users/${holder}`);

      expect(form.status).toBe(200);
      expect(gone.status).toBe(200);
      expect(gone.body).toMatchObject({ id: holder });
      expect(internalFieldsOf([form.body, gone.body])).toEqual([]);
    });
  });

  describe('for a user', () => {
    it('their form, own card and new QR password have no internal field', async () => {
      const user = world.asUser(holder);
      await newToken();
      const form = await user.get('/users/me/requests/form');
      const card = await user.get('/users/me/envcard/qrcode');
      const pass = await user
        .patch('/users/me/members/qrcode')
        .send({ password: 'another-password' });

      expect([form.status, card.status, pass.status]).toEqual([200, 200, 200]);
      expect(card.body).toMatchObject({ member_no: 1, user: { blood: 'O' } });
      expect(internalFieldsOf([form.body, card.body, pass.body])).toEqual([]);
    });

    it('an edit of their personal data returns no internal field', async () => {
      const user = await world.createUser({ history: [0, 1] });
      await world.prisma.users.updateMany({
        data: { hashedRefreshToken: 'refresh' },
      });

      const res = await world
        .asUser(user)
        .patch('/users/me')
        .send({ fname_th: 'ใหม่' });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: user, fname_th: 'ใหม่' });
      expect(internalFieldsOf(res.body)).toEqual([]);
    });
  });

  describe('for the public', () => {
    it('the QR check has no internal field, even while a token is live', async () => {
      await newToken();

      const res = await world
        .anonymous()
        .get(`/common/qrcode?qrcode_number=${QRCODE}`);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ member_no: 1, qrcode: QRCODE });
      expect(internalFieldsOf(res.body)).toEqual([]);
    });

    it('the card page with a valid token returns the card the holder sees', async () => {
      const own = await world.asUser(holder).get('/users/me/envcard/qrcode');

      const res = await readCard(`?token=${await newToken()}`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual(own.body);
      expect(res.body).toMatchObject({ user: { cid: 'cid-1' } });
    });

    const expectRefused = (res: { status: number; body: unknown }) => {
      expect(res.status).toBe(401);
      expect(fieldsOf(res.body).sort()).toEqual([
        'error',
        'message',
        'statusCode',
      ]);
    };

    it.each([
      ['no', ''],
      ['an empty', '?token='],
      ['a wrong', '?token=12345678'],
      ['a repeated', '?token=1&token=2'],
    ])('the card page with %s token is refused', async (_, query) => {
      await newToken();

      expectRefused(await readCard(query));
    });

    it("the card page with another holder's token is refused", async () => {
      const other = await world.createUser({ history: ISSUED });
      await world.giveMember(other, {
        member_no: 2,
        qrcode: '33334444',
        qrcode_pass: await bcrypt.hash(PASSWORD, 4),
      });

      expectRefused(await readCard(`?token=${await newToken('33334444')}`));
    });

    it('a token opens the card page for 5 minutes', async () => {
      const token = await newToken();
      const now = Date.now();
      const minutes = (n: number) => now + n * 60_000;

      const clockNow = jest.spyOn(Date, 'now');
      clockNow.mockReturnValue(minutes(4));
      expect((await readCard(`?token=${token}`)).status).toBe(200);

      clockNow.mockReturnValue(minutes(6));
      expectRefused(await readCard(`?token=${token}`));
    });

    it("one visitor's token still works after another enters the password", async () => {
      const first = await newToken();
      await newToken();

      expect((await readCard(`?token=${first}`)).status).toBe(200);
    });

    it("the holder's own session is not a card token", async () => {
      const session = new JwtService().sign(
        { id: holder, holderId: holder },
        { secret: ACCESS_SECRET },
      );

      expectRefused(await readCard(`?token=${session}`));
    });

    it('a card token is not a session', async () => {
      const token = await newToken();
      for (const [cookie, path] of [
        ['Authentication_User', '/users/me'],
        ['Authentication_Admin', '/admins/me'],
      ]) {
        const res = await world
          .anonymous()
          .get(path)
          .set('Cookie', `${cookie}=${token}`);
        expect(res.status).toBe(401);
      }
    });

    it('the QR check needs a QR code', async () => {
      const res = await world.anonymous().get('/common/qrcode');

      expect(res.status).toBe(400);
    });

    it('a token check exchanges only a real token for the holder', async () => {
      const token = await newToken();
      const check = (query: string) =>
        world.anonymous().get(`/common/qrcode/verify${query}`);

      expect((await check(`?token=${token}`)).body).toEqual({
        token,
        user_id: holder,
      });
      expect((await check('')).status).toBe(400);
      expect((await check('?token=')).status).toBe(400);
      expect((await check('?token=12345678')).status).toBe(400);
    });

    it.each([
      ['a wrong password', { qrcode: QRCODE, password: 'nope' }, 401],
      ['no password', { qrcode: QRCODE }, 400],
      ['no QR code', { password: PASSWORD }, 400],
      ['a filter', { qrcode: { not: 'x' }, password: PASSWORD }, 400],
    ])(
      'a QR password check with %s gives no token',
      async (_, body, status) => {
        const res = await validate(body);

        expect(res.status).toBe(status);
        expect(fieldsOf(res.body)).not.toContain('token');
      },
    );
  });

  it('a request for a new card keeps the QR password', async () => {
    const res = await world
      .asUser(holder)
      .post('/users/me/card?requestType=9')
      .send({});
    expect(res.status).toBe(201);

    expect(await newToken()).toEqual(expect.any(String));
  });
});
