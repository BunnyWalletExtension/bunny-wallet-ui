import { polyTopic } from "../../../lib/polymarket";
import { eventCategories } from "../../../lib/events";
import { topicCatalog } from "../../../lib/topic-catalog";

export async function GET(request: Request) {
  const value = new URL(request.url).searchParams.get("topic");
  const topic = eventCategories.find(name => name === value);
  if (!topic) return Response.json({ error: "Unknown news topic" }, { status: 400 });
  const result = await (new URL(request.url).searchParams.get("venue")==="polymarket" ? polyTopic(topic) : topicCatalog(topic));
  return Response.json(result, { status: result.partial && !result.markets.length ? 503 : 200,
    headers: { "Cache-Control": "no-store" } });
}
