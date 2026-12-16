import { bunnyPool } from "../../../lib/bunny-pool-server";

export async function GET() {
  try {
    const data = await bunnyPool();
    return Response.json(data.history, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch {
    return Response.json({ error: "Pool history unavailable." }, { status: 503 });
  }
}
