import { useEffect, useState } from "react";
import { Search } from "lucide-react";

export type Market = {
  id: string;
  question: string;
  yes: number;
  topic: string;
  closes_ms: string;
  snapshot_ms: string | null;
};
export type Hit = { mid: string; title: string; price: number; close: number };

export function MarketPicker({ current, pick }: { current?: Hit; pick: (hit?: Hit) => void }) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [status, setStatus] = useState("");
  const [retry, again] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (current || query.trim().length < 2) return;
    const controller = new AbortController();
    setFailed(false);
    setStatus("Searching Polymarket…");
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/social", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "search", query: query.trim() }),
          signal: controller.signal,
        });
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok) throw Error(data.error);
        setHits(data);
        setStatus(data.length ? "" : "No open YES/NO markets found.");
      } catch (e) {
        if (!controller.signal.aborted) {
          setFailed(true);
          setStatus(e instanceof Error ? e.message : "Search failed.");
        }
      }
    }, 350);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query, current, retry]);
  if (current)
    return (
      <button
        type="button"
        className="bw-market"
        onClick={() => {
          setHits([]);
          pick();
        }}
      >
        <small>Polymarket · Change market</small>
        {current.title}
      </button>
    );
  return (
    <div>
      <label className="bw-search">
        <Search size={17} />
        <input
          type="search"
          placeholder="Search Polymarket…"
          aria-label="Search Polymarket"
          maxLength={100}
          value={query}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setHits([]);
            setFailed(false);
            setStatus("");
          }}
        />
      </label>
      {status && <small role="status">{status}</small>}
      {failed && (
        <button type="button" onClick={() => again(retry + 1)}>
          Retry
        </button>
      )}
      <div className="bw-results">
        {hits.map((hit) => (
          <button key={hit.mid} type="button" className="bw-market" onClick={() => pick(hit)}>
            {hit.title}
            <small>
              YES {hit.price}¢ · NO {100 - hit.price}¢ · {new Date(hit.close).toLocaleDateString()} ·{" "}
              {hit.mid}
            </small>
          </button>
        ))}
      </div>
    </div>
  );
}
