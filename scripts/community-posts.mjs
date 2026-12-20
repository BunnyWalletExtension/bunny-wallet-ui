// Local paper fixtures. Each key is an idempotency key, independent of display order.
const markets = {
  cpi: ["Economy", 47, "Will the next US core CPI print come in below 0.3% month over month?"],
  derby: ["Sports", 59, "Will the city derby have at least 10 corners?"],
  open: ["Technology", 67, "Will Orion release its model weights before the end of Q1?"],
  sea: ["Science", 35, "Will the deep sea rover complete a 72-hour dive on its first attempt?"],
  btc: ["Crypto", 43, "Will Bitcoin close above $100,000 on the last Friday of the quarter?"],
  game: ["Esports", 53, "Will the championship series go to a fifth map?"],
  rain: ["Weather", 39, "Will the airport station record 20 mm of rain on race day?"],
  film: ["Entertainment", 56, "Will the new sci-fi film earn $100M domestically on opening weekend?"],
};

const posts = [
  [
    0,
    "cpi",
    "NO",
    "Mốc 0,3% dễ đọc nhầm thật. Ra đúng 0,3% thì NO thắng. Mình muốn xem riêng phần tiền thuê nhà trước khi đổi ý.",
  ],
  [
    1,
    "derby",
    "YES",
    "Mình đếm phạt góc theo cách hai đội lên bóng. Nếu cả hai đều giữ hai tiền vệ cánh sát biên, mốc 10 quả khá vừa sức.",
  ],
  [
    2,
    "open",
    "NO",
    "Cho dùng thử qua API và cho tải trọng số là hai mốc khác nhau. Mình đợi file tải kèm giấy phép rồi mới tính là phát hành.",
  ],
  [
    3,
    "sea",
    "YES",
    "Tớ nghiêng về YES nếu rover dùng cáp cấp điện từ tàu mẹ. Khi đó điều đáng xem nhất là độ bền của đầu nối dưới áp suất cao.",
  ],
  [
    0,
    "btc",
    "NO",
    "Mình đang nhìn giá đóng cửa thứ Sáu. Một nhịp vượt 100k giữa tuần vẫn có thể kết thúc dưới mốc này.",
  ],
  [
    1,
    "game",
    "YES",
    "Kèo này cần hai đội chia đều bốn map đầu. Mình sẽ xem thứ tự cấm chọn, nhất là đội nào được đánh map sở trường trước.",
  ],
  [
    2,
    "film",
    "YES",
    "Với vé trung bình 12,5 USD thì cần khoảng 8 triệu lượt xem. Mình nghĩ các suất chiếu premium có thể kéo số lượt cần thiết xuống.",
  ],
  [
    3,
    "rain",
    "NO",
    "Trạm đo ở sân bay cách đường đua khá xa. Dù trời mưa suốt chặng, mình vẫn muốn xem dải mưa có đi qua trạm không.",
  ],
  [
    1,
    "film",
    "NO",
    "Phim này mình muốn đi xem nhưng chắc đợi sang tuần. Nếu nhiều người cũng né cuối tuần đông như mình thì mốc 100 triệu hơi căng.",
  ],
  [
    0,
    "derby",
    "NO",
    "Một bàn thắng sớm có thể làm đội dẫn giảm nhịp. Mình nghiêng về 8–9 quả góc. Ai đang chọn cửa trên có tính kịch bản này không?",
  ],
  [
    3,
    "open",
    "YES",
    "Nếu Orion cho tải bản nhỏ trước, bản lớn ra sau thì sao? Mình nghiêng YES nếu thể lệ chấp nhận bất kỳ phiên bản nào trong dòng này.",
  ],
  [
    2,
    "sea",
    "NO",
    "72 giờ liên tục ngay lần đầu là phần mình ngại nhất. Chỉ cần phải kéo lên để thay một cảm biến là trượt kèo.",
  ],
  [
    1,
    "rain",
    "YES",
    "Mình để ý cả cơn mưa trước giờ xuất phát. Kèo tính trọn ngày nên đường đua khô lúc đua cũng chưa loại được YES.",
  ],
  [
    2,
    "game",
    "NO",
    "Đội nào xoay được hai đội hình trên cùng một map sẽ có lợi ở ván bốn. Mình đoán trận này kết thúc 3–1.",
  ],
  [
    0,
    "open",
    "YES",
    "Công bố trọng số trước cuối quý có thể giúp Orion thu hút đội ngũ làm ứng dụng. Mình nghĩ họ sẽ chọn mở một bản giới hạn trước.",
  ],
  [
    3,
    "cpi",
    "NO",
    "Có ai biết nguồn chấm kèo lấy số đã làm tròn hay số chi tiết không? 0,28% và 0,3% có thể dẫn đến hai kết quả khác nhau.",
  ],
  [
    2,
    3,
    "NO",
    "Mình chọn NO cho Aurora. Khoảng nghỉ giữa hai lần thử có đủ để thay linh kiện rồi chạy lại bài kiểm tra áp suất không nhỉ?",
  ],
  [
    3,
    2,
    "YES",
    "Với kính Nova, vài chục chiếc gửi đến khách đặt trước có thể đủ cho đợt đầu. Mình đánh giá cửa giao sớm cao hơn cửa bán rộng rãi.",
  ],
  [
    1,
    0,
    "NO",
    "Nếu kỳ tới giữ nguyên rồi kỳ sau mới giảm mạnh thì kèo này vẫn NO. Mình chỉ xét đúng một cuộc họp.",
  ],
  [
    0,
    1,
    "YES",
    "Nếu đội bị dẫn gỡ được trong mười phút đầu hiệp hai, mình nghĩ cả hai sẽ tiếp tục tấn công để tránh hiệp phụ.",
  ],
  [
    3,
    "film",
    "YES",
    "Có cảnh không gian nào đáng xem IMAX không mọi người? Mình đang đặt kỳ vọng vào số suất phòng lớn tối thứ Bảy.",
  ],
  [
    0,
    "sea",
    "NO",
    "Điều mình muốn biết là chi phí giữ tàu mẹ thêm một ngày. Nếu thời tiết xấu, đội vận hành có thể chủ động kết thúc lần lặn sớm.",
  ],
  [
    2,
    "btc",
    "YES",
    "Mình chọn YES trong kèo mô phỏng này. Mốc cần theo dõi là cây nến cuối ngày theo múi giờ của nguồn chấm, ai có giờ chính xác cho mình xin nhé.",
  ],
  [
    1,
    "open",
    "YES",
    "Mình mong có bản chạy được trên máy cá nhân để thử phân tích replay. Nếu có bản nhẹ ra trước cuối quý thì mình chọn YES.",
  ],
  [
    0,
    "film",
    "NO",
    "Thử tính ngược nhé. Nếu thứ Sáu thu 30 triệu thì hai ngày sau phải thêm 70 triệu. Mình muốn nhìn lịch suất chiếu Chủ nhật trước.",
  ],
  [
    2,
    "rain",
    "NO",
    "Mình chọn dưới 20 mm. Điện thoại báo xác suất có mưa cao cũng chưa cho biết lượng mưa tích lũy ở trạm.",
  ],
  [
    3,
    3,
    "NO",
    "Mình vẫn giữ vị thế Aurora. Mốc khiến mình đổi ý là khi đội phóng hoàn tất thử động cơ và vẫn còn đủ thời gian cho cả hai cửa dự phòng.",
    true,
  ],
  [
    1,
    "sea",
    "YES",
    "Mình chọn đội kỹ thuật lần này. Nếu họ chia ca trực đều và có phương án đổi người điều khiển ngay trên tàu thì ba ngày rất đáng thử.",
  ],
  [
    0,
    0,
    "YES",
    "Cập nhật lệnh lãi suất của mình. Vẫn giữ khối lượng cũ, chưa mua thêm. Mình sẽ xem thêm dữ liệu tiền lương trước cuộc họp.",
    true,
  ],
  [
    3,
    "game",
    "YES",
    "Kịch bản mình thích là hai đội đổi map cho nhau ngay từ đầu. Khi đó đội thua ván ba vẫn còn một lần chọn sân để kéo tới ván năm.",
  ],
  [
    2,
    2,
    "YES",
    "Mình đính kèm vị thế Nova để mọi người xem giá vào. Tin mình chờ tiếp theo là mã vận đơn của khách mua lẻ.",
    true,
  ],
  [
    1,
    "derby",
    "NO",
    "Mình đổi sang NO sau khi thử tính trường hợp cả hai hậu vệ biên bó vào giữa. Khi đó số pha tạt bị chặn ra góc có thể giảm khá nhiều.",
  ],
  [
    0,
    "rain",
    "YES",
    "Nếu hai đợt mưa đi qua cùng trạm và mỗi đợt khoảng 11 mm là đủ vượt mốc. Mình quan tâm nhất đến hướng di chuyển của đợt thứ hai.",
  ],
  [
    2,
    "cpi",
    "YES",
    "Mình chọn dưới 0,3%. Muốn kiểm tra giả thuyết này, mình sẽ tách riêng giá hàng điện tử với nhóm dịch vụ trong báo cáo.",
  ],
  [
    3,
    "btc",
    "NO",
    "Mình nghĩ giá sẽ có lúc vượt mốc rồi lùi lại trước giờ chốt. Có ai cũng theo dõi riêng 30 phút cuối ngày thứ Sáu không?",
  ],
  [
    1,
    1,
    "NO",
    "Vị thế hiệp hai của mình đây. Kể cả đội khách ghi hai bàn thì NO vẫn thắng nếu đội chủ nhà không ghi thêm. Mình giữ tới hết trận.",
    true,
  ],
];

export async function publishDemoPosts(profiles) {
  const ids = {};
  for (const [key, [topic, price, question]] of Object.entries(markets)) {
    const title = "[Test] " + question;
    const state = await profiles[0].api("market", { title, topic, price }, "feed-market-" + key);
    ids[key] = state.markets.find((m) => m.question === title).id;
  }
  for (const [author, key, side, body, share] of posts) {
    const p = profiles[author];
    const id = typeof key === "number" ? profiles[key].market : ids[key];
    const fields = { id, side, body };
    if (share) {
      const state = await p.api("read");
      const lot = state.lots.find(
        (l) =>
          !l.subscription &&
          !l.closed &&
          state.posts.some((t) => t.id === l.post && t.market_id === id && t.side === side && t.signal),
      );
      if (!lot) continue;
      const yes = state.markets.find((m) => m.id === id).yes;
      Object.assign(fields, { shareLot: lot.id, price: side === "YES" ? yes : 100 - yes });
    }
    const step = "feed-" + key + "-" + side;
    const result = await p.api("post", fields, step);
    const post = result.posts.find((t) => t.author === p.user && t.body === body);
    if (!post || post.signal) throw Error("Unexpected demo post");
  }
}
