import assert from "node:assert/strict";
import { polyDetail } from "../lib/polymarket.ts";

// These are opinions. Never create a fill, signal or wallet transaction for a demo post.
const authors = {
  bao: "965564fc-6ebb-4112-9a69-b77fd62b0fe3",
  mai: "47f320c2-b351-49e1-a549-cc496dc9e4a9",
  linh: "c4da8d99-9c30-4058-8f82-abc7ccca7d9a",
  khoa: "e87c54eb-3e9f-4046-bbd6-170de8ad8986",
};
const opinions = [
  [
    "2243313",
    "bao",
    "Sports",
    "YES",
    "Warriors vô địch NBA 2027 là kèo cửa dưới mình đang theo dõi. Mình muốn xem đội hình dự bị giữ điểm thế nào khi Curry nghỉ.",
  ],
  [
    "2431412",
    "mai",
    "Technology",
    "NO",
    "Mình nghiêng về NO cho Google cuối tháng này. Trước khi đổi ý mình sẽ xem thứ hạng trên đúng bảng đánh giá mà thị trường dùng để chốt kết quả.",
  ],
  [
    "3215013",
    "linh",
    "Economy",
    "YES",
    "Kỳ họp tháng 1, mình chọn tăng 25 điểm cơ bản. Điều có thể làm mình đổi ý là báo cáo việc làm yếu hơn kỳ vọng.",
  ],
  [
    "7737433",
    "khoa",
    "Technology",
    "NO",
    "Mình nghiêng về NO với Runway. Mốc mình đang chờ là lần công ty công bố nguồn vốn mới và kỳ hạn các khoản nợ.",
  ],
  [
    "678445",
    "bao",
    "Entertainment",
    "NO",
    "Để đứng đầu năm về doanh thu mở màn tại Mỹ, phim cần kéo được cả khán giả ít đi rạp. Mình chọn NO cho đến khi xem thêm số liệu phòng vé.",
  ],
  [
    "690683",
    "mai",
    "Crypto",
    "NO",
    "Với Variational, mình sẽ xem kỹ điều kiện nào được tính là ra mắt token. Chỉ có thông báo ngày phát hành thì mình vẫn chọn NO.",
  ],
  [
    "701503",
    "linh",
    "Crypto",
    "NO",
    "Mình đang theo dõi mốc 35.000 USD của Bitcoin trước cuối năm. Kèo này tính cả khi giá chỉ chạm mốc trong phiên nên mình sẽ kiểm tra kỹ nguồn giá.",
  ],
  [
    "7737435",
    "khoa",
    "Science",
    "NO",
    "Với Recursion, mình quan tâm nhất đến lượng tiền mặt còn lại và lịch trả nợ trước năm 2028. Hiện mình nghiêng về NO.",
  ],
];
export async function refreshDemo(db) {
  const rows = await Promise.all(
    opinions.map(async ([id, author, topic, side, body]) => {
      const res = await polyDetail(id, "7");
      const m = await res.json();
      assert(
        res.ok &&
          m.ticker === "PM-" + id &&
          m.bars?.length > 1 &&
          m.yes &&
          m.no &&
          m.books.YES.bids.length &&
          m.books.YES.asks.length,
        id,
      );
      return {
        mid: m.ticker,
        author: authors[author],
        topic,
        side,
        body,
        title: m.title,
        close: Date.parse(m.closeAt),
        price: Math.round(50 * (m.yes + m.yesBid)),
      };
    }),
  );
  await db.begin(async (q) => {
    await q`alter table posts add column if not exists archived_at timestamptz`;
    const removed = await q`update posts p set archived_at=now() from markets m
      where m.id=p.market_id and m.venue='sandbox' and p.archived_at is null
      and (p.author in ${q(Object.values(authors))} or p.id in ('135ac561-3755-4cda-8141-cf47369168e4','258797e7-29ae-4998-ad22-0e08fa0ca039','d301164c-fbce-4af4-ad0d-bd207afe065f','417ba906-e464-4e3e-84e0-5c89bd1e9594'))`;
    const now = Date.now();
    for (const [i, m] of rows.entries()) {
      await q`insert into markets values(${m.mid},'snapshot',${m.mid},${m.title},'',${m.close},'open') on conflict(id) do nothing`;
      await q`insert into quotes(market,yes,topic,snapshot_ms) values(${m.mid},${m.price},${m.topic},${now}) on conflict(market) do nothing`;
      await q`insert into posts(id,author,market_id,side,body,published_ms)
        values(${"community-v2-" + m.mid},${m.author},${m.mid},${m.side},${m.body},${now - i}) on conflict(id) do nothing`;
    }
    console.log("Archived", removed.count, "Polymarket posts", rows.length);
  });
}
