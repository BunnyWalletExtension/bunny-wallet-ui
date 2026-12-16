# BunnyWallet · Kết quả tối ưu và cách dùng trên Discover

**16/12/2026** · [Báo cáo và dữ liệu từng lượt](README.md) · [Lộ trình](../../BUNNYWALLET_NEWS_MODEL_ROADMAP.md)

## Mở lại bản đã tích hợp

Từ thư mục `bunny-wallet-website` trên máy đã chuẩn bị, chạy lệnh sau.

```sh
npm run dev:discover -- --hostname 127.0.0.1 --port 3000
```

Vào [Discover](http://127.0.0.1:3000/), chọn nội dung bài Bitcoin hoặc **Related markets**. Dòng **Matched by topic and meaning · Kalshi** xác nhận đang dùng bộ ghép mới. Dùng **Refresh matches** để tra lại. Nếu đang có máy chủ khác tại cổng 3000, có thể đổi cổng trong lệnh. Dừng bằng Ctrl+C. Chạy `npm run dev` để dùng luồng cũ.

Trên máy mới, cần Node.js 22.18 trở lên, `npm ci`, uv và checkpoint Granite đã xác thực trong `../output/news-market-matching/checkpoints/47ea694b257b703fee9253d75c2b1f2985180498/` theo [hướng dẫn mô hình](../news-market-matching/README.md). Tạo môi trường riêng một lần.

```sh
uv venv --python 3.12 research/similarity-search/.venv
uv pip install --python research/similarity-search/.venv/bin/python -r research/similarity-search/requirements.txt
```

## Những gì chạy trên website

[Trình khởi động](../../scripts/discover-dev.mjs) nạp các bài biên tập từ [Discover](../../lib/discover.ts) và mở [dịch vụ Python](discover_service.py) trên cổng loopback tự chọn. Khởi động lại nếu đã sửa nội dung nguồn. Trang web gửi ID và sự kiện, Next.js tự lấy nội dung tương ứng. Bài tự viết giữ luồng cũ và không được đưa vào SQLite.

- Bộ ghép dùng Granite CPU, Weighted BM25, FAISS Flat IP và RRF. Chỉ áp dụng cho danh mục Kalshi của yêu cầu hiện tại, tối đa 2.500 hợp đồng. Các đợt tải danh mục có thể dùng cache 40 giây của Next.js. Lượt đầu phải mã hóa tiêu đề kèo, có thể mất vài giây.
- Giữ tối đa 8 danh mục và 7.500 vector tiêu đề trong RAM. SQLite lưu vector bài biên tập và tối đa 30 ứng viên tại `../output/news-market-matching/similarity-search/discover/public.sqlite`. Cache phụ thuộc nội dung, danh mục, encoder và chính sách. Đổi giá riêng không làm đổi chỉ mục. Một danh mục khác sẽ được dựng lại theo yêu cầu.
- [API](../../app/api/related-markets/route.ts) tra lại mã đề xuất bằng truy vấn Kalshi không lưu cache. Nếu mã đã đóng, đổi tiêu đề, đổi hạn, không xác minh được hoặc bộ ghép lỗi, luồng mới không trả lệnh. Khi chỉ khớp sự kiện, chỉ hiện tên sự kiện. Lệnh trong hộp này là lệnh mô phỏng.
- Đã kiểm tra với dữ liệu Kalshi trên Chrome. Bài Bitcoin trả sự kiện liên quan. Kết quả trực tiếp, giá thay đổi và kèo đóng có kiểm thử tự động. Chưa triển khai lên máy chủ công khai.

## Số đo đối chứng

Mỗi hàng dùng cùng điều kiện trong một lần chạy. Thời gian là p95, đơn vị mili giây. Các bài đo tải HTTP dùng dữ liệu lịch sử cục bộ. Số đo dưới đây không bao gồm thời gian gọi Kalshi thật trên website.

| So sánh | Trước | Sau | Thay đổi |
|---|---:|---:|---:|
| [20K, riêng tìm vector](../../../output/news-market-matching/similarity-search/20261215T173314.802087Z/REPORT.md), NumPy → Flat | 3,19 | 1,52 | 2,1 lần |
| [500 mã, 1 client](../../../output/news-market-matching/similarity-search/http-20261215T173647.395341Z/manifest.json), dựng mỗi lượt → Flat giữ sẵn | 85,75 | 40,67 | 2,1 lần |
| [32 client, đọc lại 100%](../../../output/news-market-matching/similarity-search/cache-20261215T174349.767760Z/metrics.csv), Flat → SQLite | 1.403,64 | 16,75 | 83,8 lần |
| 32 client, đọc lại 75%, Flat → SQLite | 1.403,64 | 359,15 | 3,9 lần |

Tại 32 client, thông lượng tăng từ 22,3 lên 86,6 yêu cầu/giây khi 75% lượt đọc đã có kết quả. Khi 100% đã có kết quả, đo được 1.390,9 yêu cầu/giây. Tại 1 client, p95 hỗn hợp tăng từ 52,41 lên 58,48 ms. Chưa có số liệu tải dài hạn để quy đổi thành lượt truy cập website mỗi ngày.

**Chất lượng và độ phủ.** Hai bản Exact cùng đạt nDCG@3 0,8209 trên 86 tin và Hit@3 44/49 khi dùng vector V2 có mô tả. Với tiêu đề và cả hai sàn, 141/1.200 tin có gợi ý. Trên 49 tin có kèo trực tiếp đã biết, 43 tin tìm đúng trong top 3, chỉ 5 hiện đúng mã sau lọc. Website hiện chỉ tra Kalshi. Xem [phân tích độ phủ](README.md#scope).

**Cập nhật liên tục.** [Hai bài thử S3](README.md#continuous) có 720 thao tác ghi và 33.496 yêu cầu đọc trên danh mục mô phỏng. 33.493 phản hồi khớp đối chứng, ba yêu cầu dừng vì danh mục biến động trong cả ba lượt thử. Dịch vụ Discover hiện nhận danh mục theo yêu cầu, chưa có luồng cập nhật nền trực tiếp từ sàn.

**Cần kiểm chứng tiếp.** Đo riêng thời gian gọi sàn, lượt đầu, lượt đọc lại và tỷ lệ cache hit thực tế. Bổ sung kiểm thử tải dài hạn và duyệt nhãn độc lập trước khi đổi mặc định cho production.
