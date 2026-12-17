import { z } from 'zod';
import { authenticateWithPassword, setAuthCookies } from '@/server/auth';
import { handleApiError, jsonOk } from '@/server/http';
import { resolveTrustedClientIp } from '@/server/client-ip';

const LoginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(200),
});

export async function POST(req: Request) {
  try {
    const body = LoginSchema.parse(await req.json());
    const ip = resolveTrustedClientIp(
      req.headers,
      process.env.AUTH_TRUST_PROXY_HEADERS === 'true',
    );

    const { user, accessToken, refreshToken } = await authenticateWithPassword(
      body.email,
      body.password,
      ip,
    );
    await setAuthCookies(accessToken, refreshToken);
    return jsonOk({ user });
  } catch (err) {
    return handleApiError(err);
  }
}
