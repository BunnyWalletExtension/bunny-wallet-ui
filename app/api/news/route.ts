import { newsFeed } from "../../../lib/news-server";

export async function GET() {
  try {
    return Response.json(await newsFeed(), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not load news feeds. Try refreshing." }, { status: 503 });
  }
}
