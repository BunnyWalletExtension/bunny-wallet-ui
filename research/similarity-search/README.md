# Tìm kiếm tương đồng cho BunnyWallet ở quy mô hàng triệu tin và thị trường

**Cập nhật 16/12/2026** · [Lộ trình chung](../../BUNNYWALLET_NEWS_MODEL_ROADMAP.md) · [Tối ưu matching](../news-market-matching/MATCHING_OPTIMIZATION.md) · [Lọc chủ đề](../topic-filtering/README.md)

**Đã đo S0, S1, S3 và lượt đọc lại ở S4 cục bộ.** Với 20.000 hợp đồng, giữ sẵn Weighted BM25 và FAISS Flat IP cho p95 10,32 ms khi đã có vector tin. Riêng BM25 mất 8,75 ms ở p95. [Kết quả và cách chạy](#replay) ở cuối trang.

**S3 · Cập nhật liên tục.** [Hai bài thử đồng thời](#continuous) ghi nhận 33.493 phản hồi khớp đối chứng và 3 yêu cầu dừng vì danh mục không ổn định. Dữ liệu thay đổi là mô phỏng.

**Độ phủ V2.** Với 20.000 hợp đồng và chỉ dùng tiêu đề, 43/49 tin có kèo trực tiếp đã biết tìm đúng trong top 3. Sau bước xét hiển thị, chỉ 5/49 tin hiện đúng mã. [Xem phân tích độ phủ](#scope).

**[Bảng tổng kết và cách chạy Discover](RESULTS.md)** · Đã nối FAISS và SQLite vào bản cục bộ qua `npm run dev:discover`. Chưa đo một triệu hợp đồng hoặc triển khai production. Các đường dẫn tới `../../../output/` dùng dữ liệu cục bộ ngoài repo.

## 1. Chọn đúng bài toán cần tăng tốc

| Tác vụ | Dữ liệu cần tra | Thời điểm xử lý |
|---|---|---|
| Phân loại chủ đề | Nếu dùng một vector đại diện mỗi chủ đề, chỉ có 12 vector | Khi nhập hoặc sửa nội dung. Dùng tích vô hướng chính xác |
| Tin mới → hợp đồng | Danh mục đang mở, đúng sàn và phạm vi truy vấn | Một lần cho mỗi phiên bản tin, có thể chạy theo lô |
| Hợp đồng mới → tin | Tập tin gần đây và tin cũ còn được đọc | Chọn những tin cần chạy lại chiều thuận |
| Mở một bài trên Discover | Danh sách kết quả đã lưu, trạng thái và giá mới nhất | Đọc theo ID. Chỉ chạy lại khi thiếu, hết hạn hoặc có thay đổi |
| Tái hiện benchmark | Danh mục lịch sử đúng thời điểm của tin | Tách khỏi chỉ mục đang phục vụ website |

Một triệu tin nhân một triệu hợp đồng tạo ra 10¹² cặp. Chỉ riêng ma trận điểm FP32 đầy đủ đã chiếm 4 TB. Hệ thống chỉ cần lưu các ứng viên đầu của từng tin. Để dự toán tải, đo riêng số hợp đồng đang mở, số tin mới mỗi giây, số lần thay đổi nội dung hợp đồng và số lần đọc lại bài. Một triệu bài lưu trữ không đồng nghĩa với một triệu truy vấn mỗi giây.

### Điểm nghẽn trong code hiện tại

| Vị trí | Hành vi quan sát được | Thay đổi đề xuất |
|---|---|---|
| [API của website](../../app/api/related-markets/route.ts) và [client chạy song song](../../lib/discover-shadow.ts) | Mỗi lần lấy các trang Kalshi tối đa 500 mã mỗi truy vấn, bổ sung theo series. Client chuyển tối đa 2.500 hợp đồng sang Python | Đồng bộ danh mục phía máy chủ, gửi ID tin hoặc văn bản cùng phạm vi và phiên bản danh mục |
| [Matcher.match và Matcher.dense](../news-market-matching/discover_shadow.py) | Đã lưu vector tiêu đề công khai. Mỗi request vẫn tạo lại Engine, phân tích hợp đồng, dựng BM25 và gọi np.stack | Dựng một lần cho mỗi phiên bản danh mục, thay nguyên bộ chỉ mục sau khi kiểm tra |
| [dense_hits](../news-market-matching/stage4.py) | Nhân ma trận và sắp xếp toàn bộ điểm để lấy top 50 | Giữ làm mốc. So với tìm top K chính xác bằng FAISS rồi mới so với ANN |
| [Engine.lexical](../news-market-matching/entity_rank.py) và [rrf](../news-market-matching/retrieve.py) | Từ khóa có trọng số tên riêng, bí danh và thống kê theo danh mục | Giữ nguyên khi thay chỉ mục vector. Đo riêng thời gian của từ xuất hiện nhiều |

## 2. Mốc thực nghiệm để tái tạo

Lần thử cục bộ dùng FAISS CPU 1.16.1, Granite 768 chiều, 20.000 hợp đồng và 1.200 tiêu đề V2. Dùng vector FP32 đã chuẩn hóa, truy vấn đơn luồng, làm nóng 60 lượt, trộn thứ tự với seed 23. HNSW dùng M = 32, efConstruction = 160, bốn luồng khi xây. Thời gian dưới đây chỉ tính lời gọi tìm 50 vector. Đã giữ cố định Weighted BM25, RRF k = 60 và 30 kết quả sau ghép.

| Chỉ mục | p50 (ms) | p95 (ms) | Recall@50 so với Flat | Top 3 sau ghép giống Flat cả thứ tự | nDCG@3 sau ghép (số tin) | Hit@3 trực tiếp |
|---|---:|---:|---:|---:|---:|---:|
| Flat IP | 1,303 | 1,627 | 100% | 1.200/1.200 | 0,8209 (86) | 44/49 |
| HNSW efSearch 64 | 0,112 | 0,183 | 85,62% | 879/1.200 | 0,7920 (82) | 43/49 |
| HNSW efSearch 128 | 0,188 | 0,284 | 93,23% | 1.013/1.200 | 0,8091 (84) | 44/49 |
| HNSW efSearch 256 | 0,366 | 0,553 | 96,81% | 1.095/1.200 | 0,8147 (86) | 44/49 |
| HNSW efSearch 512 | 0,724 | 1,085 | 98,90% | 1.156/1.200 | 0,8127 (86) | 44/49 |

**Cách đọc.** efSearch 256 tiết kiệm khoảng 1,07 ms ở p95 của riêng bước tìm vector. Có 105 tin đổi top 3. Chưa thể kết luận API nhanh hơn ba lần. Hai hàng đầu của HNSW có ít tin đủ nhãn hơn. Khi chọn cấu hình phải chấm lại trên tập chung. Flat IP cũng khác thứ hạng NumPy gốc ở 2/1.200 tin sau ghép, cần kiểm tra hòa điểm và sai số số thực trước khi quy lỗi cho ANN.

Các số này ghi lại từ lần chạy tạm. Môi trường thử và kết quả thô đã được dọn. Đã chạy lại hai bản Exact ở mục 5. Các số HNSW vẫn là kết quả thăm dò. Không suy ra p95 hay RAM ở một triệu hợp đồng từ bảng này.

## 3. Lộ trình triển khai

### S0 · Khóa dữ liệu và dựng đối chứng

1. Dùng [snapshot và manifest V2](../../../output/news-market-matching/benchmark-v2/run/manifest.json), [nhãn 120 tin](../../../output/news-market-matching/benchmark-v2/reviewed/aae3b2aef9dc3b0b/ASSESSMENT.md) và [bảng điểm Weighted BM25](../../../output/news-market-matching/benchmark-v2/weights/REPORT.md). Đối chiếu hash trước khi chạy. Nếu thiếu dữ liệu, ghi rõ phần thiếu thay vì âm thầm tải danh mục hiện tại.
2. Tái sử dụng [matrix](../news-market-matching/v2_run.py) với thứ tự danh mục và truy vấn gốc. Khóa [revision Granite](../news-market-matching/checkpoints.py), tokenizer, 128 token, batch 64 và cách ghép tiêu đề với mô tả. Khi kiểm thử Discover, chạy thêm một bản chỉ dùng tiêu đề trên đúng danh mục đó.
3. Lưu ánh xạ hàng vector → ID hợp đồng có mã sàn. Kiểm tra vector hữu hạn, chuẩn khác 0, đúng số chiều. Chuẩn hóa L2 cả truy vấn và tài liệu để dùng cosine qua tích vô hướng. Xem [quy ước khoảng cách FAISS](https://github.com/facebookresearch/faiss/wiki/MetricType-and-distances).
4. Dùng NumPy và IndexFlatIP làm đối chứng. Lấy 50 ứng viên mỗi nhánh, giữ nguyên cách ghép RRF. Phân xử hòa điểm theo ID ổn định, ghi lại điểm quanh vị trí 50 nếu hai cách trả ID khác nhau. Khi dữ liệu lớn, tính kết quả chuẩn theo khối trên mẫu truy vấn cố định, gộp top K từng khối.

**Hoàn thành khi** có danh sách ID, thứ hạng, thời gian từng bước và báo cáo sai khác tái tạo được trên cả 1.200 tin. Mốc cần đối chiếu là 0,8209 nDCG@3 trên 86 tin và 44/49 Hit@3 trực tiếp.

### S1 · Loại chi phí dựng lại chỉ mục trong request

- [x] Nạp một bộ gồm danh mục, ánh xạ ID, vector, BM25, bí danh, tín hiệu thực thể và phiên bản cấu hình. Dùng lại cho nhiều truy vấn. Tách thời gian khởi động khỏi thời gian phục vụ.
- [x] Xây phiên bản kế tiếp ở nền, kiểm tra hash và số dòng, rồi đổi tham chiếu khi cả hai nhánh cùng sẵn sàng. Request đang xử lý dùng trọn phiên bản cũ. Tránh ghi đồng thời vào chỉ mục đang được đọc theo [hướng dẫn đa luồng FAISS](https://github.com/facebookresearch/faiss/wiki/Threads-and-asynchronous-calls).
- [x] So ba bản trên cùng dữ liệu gồm dịch vụ hiện tại, NumPy giữ sẵn chỉ mục và Flat IP giữ sẵn chỉ mục. Đo cả mã hóa tin, BM25, tìm vector, RRF, lọc, tuần tự hóa và HTTP. Đo riêng lượt đầu, lượt đã làm nóng và khi có nhiều người đọc.

**Quyết định.** Nếu bản Exact đáp ứng mục tiêu tải và RAM, giữ cho ứng dụng. Tiếp tục S2 ngoại tuyến để tìm quy mô bắt đầu cần ANN. Nếu BM25 hoặc mã hóa chiếm phần lớn thời gian, ưu tiên xử lý theo lô, dùng lại kết quả và tối ưu nhánh đó trước.

### S2 · So sánh thuật toán ở nhiều quy mô

| Thứ tự | Cấu hình thử ban đầu | Câu hỏi cần trả lời |
|---|---|---|
| 1 | Flat IP trên cùng danh mục hợp lệ | Mốc chính xác, tốc độ và chi phí RAM là bao nhiêu? |
| 2 | HNSW Flat với M = 16, 32. Bắt đầu efConstruction = 160. Thử efSearch = 64, 128, 256, 512 | Cấu hình nhỏ nhất giữ được chất lượng sau ghép là gì? |
| 3 | IVF Flat. Thử số cụm quanh căn bậc hai của số vector, thay đổi nprobe = 4, 16, 64 và giới hạn theo số cụm | Khi nào tìm theo cụm có lợi hơn duyệt đồ thị? |
| 4 | IVF-PQ, thử 64 hoặc 96 đoạn cho 768 chiều, 8 bit mỗi đoạn. Đối chiếu HNSW có nén scalar nếu thiếu RAM | Lấy dư 2 hoặc 4 lần rồi tính lại chính xác bằng vector gốc có đáng chi phí đọc và lưu trữ? |

Với IVF và PQ, học cụm và bảng mã từ mẫu đại diện của danh mục có sẵn tại thời điểm xây. Tách bước này khỏi việc huấn luyện encoder. Thử ít tham số ở 20K trước khi mở rộng. Tham khảo [HNSW gốc](https://arxiv.org/abs/1603.09320), [cấu trúc chỉ mục FAISS](https://github.com/facebookresearch/faiss/wiki/Faiss-indexes) và [đánh đổi khi nén và tính lại điểm](https://qdrant.tech/documentation/manage-data/quantization/).

- **20K thật → 100K → 500K → 1M.** Giữ một nhóm truy vấn cố định qua các mốc. Tính lại đáp án Exact cho từng mốc. Chỉ mở rộng 5M và 10M nếu mục tiêu sử dụng hoặc kết quả đo cho thấy cần thiết.
- **Thiếu dữ liệu thật.** Có thể dùng vector mô phỏng theo cụm với seed cố định để đo tải. Tránh nhân bản nguyên 20K vector vì gây hòa điểm hàng loạt. Báo riêng dữ liệu thật, dữ liệu mô phỏng và lịch sử đã đóng. Chỉ báo chất lượng ghép tin khi có nhãn phù hợp với danh mục đang đo.
- **Bộ nhớ.** Một triệu vector Granite FP32 chiếm 3,072 GB thô. Hai tập một triệu tin và một triệu hợp đồng chiếm 6,144 GB. Đo thêm đồ thị, postings BM25, metadata, encoder, bản sao và đỉnh RAM lúc đổi phiên bản. Trên máy 16 GB, chạy từng cấu hình riêng và ghi nhận swap.

**Hoàn thành khi** có bảng đánh đổi giữa độ phủ, p95, số truy vấn mỗi giây và RAM theo từng quy mô. Chọn tối đa hai cấu hình để thử cập nhật liên tục.

### S3 · Kiểm tra bộ lọc và cập nhật danh mục

**Lọc theo thời điểm.** Chỉ xét hợp đồng thuộc sàn được yêu cầu, đã mở và còn hiệu lực ở `as_of`. Áp cùng phạm vi cho Exact, ANN và BM25. Tạo đáp án Exact sau khi lọc. Nếu chỉ lấy 50 kết quả rồi loại kèo đã đóng, danh sách có thể thiếu ứng viên hợp lệ. Với tập nhỏ sau lọc, thử quét Exact trên tập đó. Chủ đề vẫn là tín hiệu tùy chọn trừ khi người dùng chọn bộ lọc cụ thể.

**Bài đo cần có.** Thử các trường hợp còn 100%, 10%, 1%, 0,1%, dưới 50 và 0 hợp đồng hợp lệ. So cả bộ lọc gắn chặt với ngữ nghĩa và bộ lọc độc lập. Dùng một chuỗi thao tác cố định gồm thêm, sửa, đóng, mở lại, đọc và khởi động lại. Tại mỗi mốc, so với bản Exact đã áp cùng chuỗi cập nhật. Thiết kế dựa trên [Big ANN Benchmarks](https://big-ann-benchmarks.com/neurips23.html), [ACORN về truy vấn có điều kiện](https://arxiv.org/abs/2403.04871) và [FreshDiskANN về dữ liệu thay đổi liên tục](https://arxiv.org/abs/2105.09613).

| Phương án | Khi nên thử | Kiểm tra bắt buộc |
|---|---|---|
| FAISS cục bộ | Benchmark hoặc danh mục đổi theo đợt | HNSW của FAISS không hỗ trợ xóa trực tiếp. Giữ bản nền chỉ đọc, danh sách ID mất hiệu lực và phần thay đổi nhỏ tìm bằng Exact. Gộp theo ID phiên bản mới nhất, lấy thêm ứng viên nếu thiếu rồi dựng lại nền khi phần thay đổi làm chậm truy vấn. [Giới hạn FAISS](https://github.com/facebookresearch/faiss/wiki/Guidelines-to-choose-an-index) |
| Qdrant | Nhiều cập nhật, nhiều tiến trình dùng chung hoặc cần lọc khi duyệt đồ thị | Tạo chỉ mục metadata cho sàn, trạng thái, khoảng mở và đóng trước khi nạp dữ liệu. Kiểm tra độ phủ với nhiều điều kiện kết hợp. [Chỉ mục Qdrant](https://qdrant.tech/documentation/manage-data/indexing/) |
| PostgreSQL + pgvector | Nếu đã chọn PostgreSQL và muốn giảm số dịch vụ | Kiểm tra số kết quả sau lọc và chế độ quét lặp theo phiên bản cài đặt. So cùng dữ liệu và mức tải với Qdrant. [Hướng dẫn pgvector](https://github.com/pgvector/pgvector#filtering) |

**Cập nhật cả hai nhánh.** Khi thêm, sửa hoặc đóng kèo, cập nhật danh sách từ, bí danh, tần suất tài liệu và độ dài trung bình của BM25. Kiểm tra sai lệch với bản dựng lại toàn phần vì thay đổi thống kê có thể đổi điểm cả hợp đồng cũ. Nếu chưa đồng bộ được hai nhánh, giữ phiên bản ổn định trước đó và kiểm tra lại trạng thái kèo khi trả kết quả.

### S4 · Ghép tăng dần và lưu kết quả cho bài công khai

| Thay đổi | Công việc cần thực hiện |
|---|---|
| Tin mới hoặc sửa nội dung | Khử trùng theo ID và hash văn bản chuẩn hóa. Mã hóa một lần cho mỗi phiên bản nội dung và encoder. Tìm trên danh mục đang mở, lưu tối đa 30 mã, điểm, phiên bản và thời điểm tính |
| Hợp đồng mới hoặc đổi điều kiện | Cập nhật hai chỉ mục. Tìm ngược trong tin gần đây bằng từ khóa và vector. Chạy lại chiều tin → hợp đồng cho những bài được chọn và bài đang tham chiếu mã vừa sửa |
| Chỉ đổi giá | Cập nhật báo giá riêng. Giữ vector nếu văn bản dùng để mã hóa giữ nguyên |
| Hợp đồng đóng hoặc bị vô hiệu | Đánh dấu hết hiệu lực ngay, loại khỏi kết quả đã lưu qua danh sách bài tham chiếu, bổ sung ứng viên và kiểm tra lần cuối trước khi hiển thị |
| Đổi model, cách chuẩn hóa hoặc cách ghép điểm | Đánh phiên bản mới. Dựng song song, chạy lại bài kiểm tra và đổi phiên bản phục vụ. Giữ bản trước để quay lại |

**Giới hạn của tìm ngược.** Một hợp đồng có thể vào top 3 của một tin dù tin đó nằm ngoài top K khi tìm theo chiều ngược. Lấy mẫu tin ngẫu nhiên để chạy lại đầy đủ sau từng đợt cập nhật. Đo tỷ lệ các bài đáng lẽ đổi top 3 nhưng không được chọn cập nhật và độ trễ đến lúc sửa. So cửa sổ 1, 7 và 30 ngày, ưu tiên thêm bài cũ đang được xem. Nếu độ phủ thấp, mở rộng cửa sổ hoặc quét lại theo lô.

**Lưu trữ tối thiểu dự kiến**

- `documents` lưu loại, sàn, ID gốc, phiên bản, hash nội dung, thời điểm và trạng thái. Khóa vector gắn với hash nội dung, revision encoder và phiên bản tiền xử lý.
- `matches` lưu phiên bản bài, mã hợp đồng, thứ hạng, phiên bản thuật toán, mốc danh mục đã xử lý và thời hạn làm mới. Lập chỉ mục ngược theo mã hợp đồng. Dùng mốc danh mục để theo dõi độ mới, tránh vô hiệu toàn bộ cache chỉ vì một giá vừa đổi.
- `jobs` lưu loại việc, ID, phiên bản nguồn, số lần thử và trạng thái. Tạo việc cùng giao dịch cập nhật dữ liệu. Worker có thể nhận lại việc sau sự cố. Bỏ cập nhật cũ đến trễ và chặn ghi trùng. Ghi lại cùng ID có thể ghi đè dữ liệu mới hơn nếu thiếu kiểm tra phiên bản. Xem [Qdrant Points](https://qdrant.tech/documentation/manage-data/points/) và [PostgreSQL SKIP LOCKED](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE).

Chỉ tính trước cho bài công khai được phép lưu. Giữ nguyên nguyên tắc [dịch vụ hiện tại](../news-market-matching/discover_shadow.py) về nội dung người dùng nhập riêng. Khi đọc, xác nhận lại trạng thái và giá qua nguồn hiện hành. Nếu không xác minh được, ẩn thao tác giao dịch. Tách lỗi dịch vụ khỏi kết quả không khớp.

### S5 · Thử với Discover và quyết định triển khai

1. **Chạy song song.** Dùng [cơ chế so sánh hiện có](../news-market-matching/STAGE5.md), giữ kết quả người dùng nhìn thấy. Khi chuyển sang truy vấn bằng ID, thay kiểm tra dựa trên danh sách gửi kèm bằng xác thực phiên bản, phạm vi và từng mã trả về. Không tăng giới hạn payload lên hàng triệu bản ghi.
2. **Đo hai đường xử lý.** Đường đọc kết quả có sẵn gồm tra ID, xác minh trạng thái và giá. Đường tính mới gồm hàng đợi, mã hóa, BM25, vector, RRF, lọc và ghi kết quả. Đo thời gian đầu cuối trực tiếp, không cộng các p95 thành phần.
3. **Kiểm thử sự cố.** Thử worker dừng giữa chừng, job lặp, sự kiện đến sai thứ tự, vector sai revision, danh mục rỗng, kèo đóng trong lúc tìm và mất dịch vụ vector. Chỉ dùng BM25 dự phòng nếu danh mục còn hợp lệ. Quay lại đồng thời phiên bản vector và BM25 trước đó khi cần.
4. **Chỉ mở dần sau khi đạt tiêu chí.** Nếu độ phủ hoặc độ mới giảm, giữ đường phục vụ cũ. Chưa cần thêm Redis, Kafka hoặc chia cụm trước khi đo được nút thắt cụ thể.

## 4. Cách chấm và tiêu chí ra quyết định

Các ngưỡng dưới đây là **mục tiêu thử nghiệm ban đầu**, chưa phải cam kết hiệu năng. Chốt ngưỡng theo tải thực tế trước khi mở tập kiểm định mới.

| Chỉ số | Cách đo và quyết định |
|---|---|
| Recall@50 của ANN | Chia số ID trùng với Exact cho min(50, số ứng viên hợp lệ), rồi lấy trung bình theo tin. Khi không có ứng viên, đo riêng tỷ lệ trả rỗng đúng. Thử ngưỡng ≥ 98% theo từng nhóm lọc quan trọng |
| Chất lượng ghép | So nDCG@3 và Hit@3 trước và sau lọc trên đúng các tin đủ nhãn chung. Ngưỡng thăm dò là giảm tối đa 0,005 nDCG@3 và không giảm số tin trúng trực tiếp. Báo khoảng tin cậy ghép cặp theo cụm sự kiện và duyệt thêm nếu còn bất định |
| Tốc độ và tải | Chạy ít nhất ba lần mỗi cấu hình, ghi p50/p95/p99, QPS hoàn thành, lỗi, thời gian chờ, tỷ lệ trúng cache và số truy vấn đang chạy. Thử 1, 4, 16, 32 client, sau đó phát lại tải theo giờ cao điểm. Tách truy vấn đơn và xử lý theo lô |
| Độ mới và đúng trạng thái | Đo từ lúc nhận thay đổi đến lúc truy vấn nhìn thấy phiên bản mới. Kiểm tra sau khi worker khôi phục. Không trả hợp đồng đã đóng như một kèo còn giao dịch được trong bộ kiểm thử |
| Chi phí | Ghi thời gian dựng, nạp lại, kích thước tệp, RAM đỉnh, CPU và chi phí cập nhật. Ưu tiên cấu hình đơn giản nhất đáp ứng tải và chất lượng |

Với ngưỡng trên, **chưa chọn HNSW để thay Flat ở 20K**. efSearch 256 chưa đạt 98% Recall@50. efSearch 512 đạt độ phủ vector nhưng giảm khoảng 0,0082 nDCG@3 trong lần thử. Cần đo lại qua nhiều lần dựng đồ thị và trên tập độc lập.

<a id="replay"></a>

## 5. Kết quả S0 và S1 ngày 16/12/2026

### Đối chứng V2

[Run cục bộ](../../../output/news-market-matching/similarity-search/20261215T173314.802087Z/REPORT.md) dùng 20.000 hợp đồng, 1.200 tin, Granite 768 chiều, Weighted BM25 và RRF k = 60. Mỗi nhánh lấy 50 ứng viên, giữ 30 sau ghép. Đã làm nóng 60 lượt cho mỗi bản giữ sẵn, sau đó chạy 3 lượt theo cùng thứ tự trộn với seed 23. Thời gian dưới đây gồm tìm kiếm, ghép, kiểm tra hạn và tạo JSON từ vector có sẵn. Không gồm HTTP và mã hóa.

| Phương án | Số lượt | p50 (ms) | p95 (ms) | p99 (ms) | BM25 p95 (ms) | Vector p95 (ms) |
|---|---:|---:|---:|---:|---:|---:|
| NumPy giữ sẵn | 3.600 | 6,33 | 12,07 | 14,11 | 8,78 | 3,19 |
| FAISS Flat IP giữ sẵn | 3.600 | 4,63 | 10,32 | 12,33 | 8,75 | 1,52 |

Dựng một lần mất 3,49 giây với NumPy và 3,51 giây với Flat. Khi dựng lại cả hai nhánh cho cùng một tin ở mỗi lượt, trung vị của 3 lần là 3,58 giây. Mẫu này chỉ dùng để kiểm tra chi phí dựng. Dịch vụ Discover thực tế giới hạn 2.500 hợp đồng mỗi yêu cầu.

**Chất lượng.** Cả hai bản và WBG gốc cùng đạt **0,8209 nDCG@3 trên 86 tin đủ nhãn chung** và **44/49 Hit@3 trực tiếp**. Hai bản giữ sẵn trùng 50/50 ID ở mọi tin, khác thứ tự vector ở 7 tin và trùng thứ tự top 3 sau ghép ở 1.200/1.200 tin. [Bảng sai khác](../../../output/news-market-matching/similarity-search/20261215T173314.802087Z/disagreements.csv) gồm 13 tin có thứ tự vector khác nhau hoặc danh sách sau ghép khác WBG gốc.

So với WBG chạy theo lô, cả hai cùng đảo hạng 1 và 2 ở tin `3a06427f59a07097`. Trong bộ điểm Granite gốc, `P:7336002` đứng trên `P:7510785` ở hạng 5 với chênh lệch 5,96 × 10⁻⁸. Sau chuẩn hóa lại và tìm từng tin, hai mã đảo vị trí. RRF dùng thứ hạng nên thay đổi này đủ làm đổi thứ tự đầu bảng.

### HTTP cục bộ với 500 hợp đồng Kalshi

[http_replay.py](http_replay.py) phát lại cùng 32 tin công khai ở mốc V2, 3 đợt mỗi mức tải, một worker và Granite CPU. Mỗi ô là **p95 mili giây / số yêu cầu hoàn thành mỗi giây**. Phép đo tính từ lúc tạo yêu cầu đến khi đọc xong JSON trên loopback, gồm cả thời gian chờ. Không gồm lấy dữ liệu từ sàn hay Next.js.

| Cách phục vụ | 1 client | 4 client | 16 client | 32 client |
|---|---:|---:|---:|---:|
| Matcher hiện tại | 85,75 / 12,01 | 435,12 / 11,32 | 1.401,39 / 12,12 | 2.528,56 / 11,91 |
| NumPy giữ sẵn | 41,15 / 25,34 | 164,33 / 25,51 | 713,72 / 24,20 | 1.264,24 / 24,19 |
| Flat IP giữ sẵn | 40,67 / 25,56 | 185,97 / 25,03 | 645,99 / 25,47 | 1.196,87 / 25,60 |

[Manifest HTTP](../../../output/news-market-matching/similarity-search/http-20261215T173647.395341Z/manifest.json) ghi thời gian dựng và lượt đầu riêng. Matcher hiện tại nhận lại danh mục qua HTTP, mã hóa tiêu đề kèo ở lượt đầu (1.825 ms) rồi dùng cache. Hai bản giữ sẵn nhận mã phiên bản, đã dành lần lượt 3,18 và 3,17 giây dựng trước khi phục vụ. Cả ba dùng chung encoder đã nạp, chỉ dùng tiêu đề kèo và trả cùng `rawTickers` top 3 trên mẫu đo. Đây là so sánh cả hai thay đổi về payload và cách dựng chỉ mục. Tải 32 client là đợt ngắn 32 yêu cầu, chưa đo tải liên tục.

**Lý do thử S4.** Trên [các lượt Flat đã làm nóng](../../../output/news-market-matching/similarity-search/http-20261215T173647.395341Z/stages.json) gộp mọi mức tải, p95 mã hóa là 38,17 ms, tìm vector 0,26 ms. Chưa có cơ sở chọn HNSW ở quy mô này.

### S4 · Đọc lại tin công khai

[PublicMatches](public_matches.py) chỉ nhận ID và phiên bản tin đã đăng ký ở máy chủ. Yêu cầu kèm văn bản tự do bị từ chối. SQLite lưu hash văn bản, vector Granite, phiên bản danh mục, cấu hình xếp hạng, thời hạn và tối đa 30 mã kèm hạng, điểm RRF và tín hiệu xét hiển thị. SQLite không lưu nội dung bài hay giá.

- Khi tin thay đổi nội dung, mã hóa lại. Khi hết hạn (mặc định một giờ), đổi danh mục hoặc đổi chính sách, có thể dùng lại vector cùng nội dung và encoder. Bản cập nhật cũ hoặc cùng phiên bản nhưng khác nội dung bị từ chối.
- Mỗi lần đọc đều tra trạng thái và giá theo ID, loại kèo vừa đóng hoặc thiếu dữ liệu rồi xét lại các ứng viên còn lại. Nếu không xác minh được và không còn ứng viên hiển thị, trả `status_unavailable`. Chỉ mục ngược cho phép `invalidate(ticker)` đánh dấu bài liên quan để tính lại ở lần đọc tới.
- [Kiểm thử](test_public_matches.py) bao gồm đọc đồng thời, khởi động lại, đổi giá, đóng và mở lại, mất nguồn trạng thái, sửa bài, đổi encoder và lỗi mã hóa. Các ca có kèo trực tiếp và chỉ có sự kiện dùng quy tắc hiển thị hiện tại với dữ liệu kiểm thử.

[Đo HTTP](cache_replay.py) trên 500 hợp đồng Kalshi, một worker và Granite CPU. [Kết quả cục bộ](../../../output/news-market-matching/similarity-search/cache-20261215T174349.767760Z/metrics.csv) ghi p95 theo mili giây. Mỗi ô gồm 3 đợt × 32 yêu cầu. Cột hỗn hợp thay mỗi yêu cầu thứ tư bằng một tin chưa lưu. Tỷ lệ 75% được đặt trước để thử tải.

| Client | Tính lại bằng Flat | Đọc lại 100% | Đọc lại 75% | Yêu cầu/giây khi đọc lại 75% |
|---:|---:|---:|---:|---:|
| 1 | 52,41 | 1,91 | 58,48 | 69,8 |
| 4 | 219,61 | 7,01 | 49,89 | 84,4 |
| 16 | 824,04 | 13,28 | 218,32 | 90,7 |
| 32 | 1.403,64 | 16,75 | 359,15 | 86,6 |

Lượt tính và ghi lần đầu có p95 **71,97 ms** trên 32 tin với một client. Khi tải hỗn hợp, bài mới có thể làm lượt đọc lại phải chờ. Với một client, p95 hỗn hợp cao hơn bản Flat dù số yêu cầu hoàn thành mỗi giây tăng.

**Giới hạn.** Đã đối chiếu top 3, cảnh báo và quyết định hiển thị với Flat cho 128 tin qua 1.184 yêu cầu HTTP, không thấy sai khác. Trong 128 tin có 127 tin không hiển thị và một tin chỉ hiện sự kiện. Mẫu này chưa đo được chất lượng kèo trực tiếp. Giá mô phỏng và trạng thái lịch sử nằm trong bộ nhớ, chưa tính độ trễ gọi sàn. Đây là các đợt ngắn trên máy cục bộ. [Thư mục kết quả](../../../output/news-market-matching/similarity-search/cache-20261215T174349.767760Z/) có manifest, từng lượt đọc và SQLite.

<a id="scope"></a>

### S3 · Lọc trước tìm kiếm và cập nhật danh mục

[MarketBook](market_book.py) nhận từng bản ghi đầy đủ kèm vector và số phiên bản theo mã. Bản cũ bị bỏ qua, bản trùng không làm đổi chỉ mục, hai nội dung khác nhau cùng phiên bản bị từ chối. Danh mục chỉ gồm các mã đang hoạt động, đúng sàn và chủ đề nếu có chỉ định, thỏa `opens <= as_of < closes`. Khi dữ liệu đổi hoặc qua mốc thời gian, lần đọc kế tiếp dựng lại cả BM25 và Flat trên cùng tập, gồm cả bí danh và thống kê từ.

Khi truyền `book.at` vào [PublicMatches](public_matches.py), cache kiểm tra lại danh mục sau khi lấy trạng thái. Nếu danh mục đổi giữa chừng, hệ thống tính lại tối đa ba lượt rồi báo lỗi nếu vẫn chưa ổn định. [Kiểm thử](test_market_book.py) bao gồm thêm, sửa, đóng, mở lại, cập nhật muộn, phát lại lịch sử khi khởi động lại và đóng 60 mã đứng đầu để buộc tìm ngoài 30 mã đã lưu. Cần chuyển thay đổi trạng thái vào book để bù ngoài top 30. Nếu chỉ có thay đổi từ nguồn giá, bước cuối vẫn loại kèo đóng nhưng chỉ bù trong danh sách đã lưu.

**Đối chứng.** [Kết quả lọc](../../../output/news-market-matching/similarity-search/filters-20261215T175119.259010Z/filters.json) dùng 32 tin cố định, seed 23, vector V2 có mô tả. Thử tập ngẫu nhiên còn 20.000, 2.000, 200, 20, 7 và 0 mã. Thử thêm bốn mức giữa với tập ưu tiên Crypto. Trên 288 lượt còn ứng viên, Flat có cùng tập ID top min(50, N) với NumPy dựng riêng sau lọc. 32 lượt không có mã đều trả rỗng. Cả 320 lượt trùng thứ tự BM25 và top 3 sau ghép. Chưa đo ANN hay độ trễ khi phải dựng lại liên tục. Bản thử này dựng đồng bộ trong bộ nhớ, cần nguồn lịch sử bên ngoài để phát lại sau khi khởi động.

<a id="continuous"></a>

### S3 · Đọc cache khi danh mục thay đổi liên tục

Hai bài thử dùng chung SQLite, mỗi luồng đọc mở một kết nối riêng. Bắt đầu với 64 mã mô phỏng, bốn bài công khai giả lập và vector hai chiều có nhiều điểm hòa. Mỗi chu kỳ thêm một mã mới có khả năng vào top 3, sửa từ Bitcoin sang Ethereum, đóng, gửi lại bản sửa cũ, lặp thông báo đóng rồi mở lại. Mã và giá được kiểm tra theo phiên bản nguồn. Các lần cập nhật muộn và trùng phải giữ nguyên danh mục.

| Phép thử | Thao tác ghi | Yêu cầu đọc | Khớp đối chứng | Dừng do danh mục đổi liên tiếp |
|---|---:|---:|---:|---:|
| [Chèn thay đổi lúc đọc giá](../../../output/news-market-matching/similarity-search/continuous-20261215T175658.556631Z/summary.json), 8 luồng đọc | 600 | 9.600 | 9.600 | 0 |
| [Ghi độc lập theo thời gian](../../../output/news-market-matching/similarity-search/stream-20261215T175732.863791Z/summary.json), 4 luồng đọc | 120 | 23.896 | 23.893 | 3 |

- [continuous_replay.py](continuous_replay.py) buộc tất cả luồng đã lấy giá cũ phải chờ thao tác ghi trước khi hoàn tất. Sau mỗi thao tác, mỗi luồng đọc lại một lần. Qua 100 chu kỳ, 3.200 yêu cầu phải thử lại, 2.000 lượt so sánh ghi nhận thay đổi top 3. Kiểm tra cả 30 mã theo thứ tự trong SQLite và khởi động lại giữa chừng bằng cách mở lại DB, phát lại lịch sử. Từ lúc áp dụng thay đổi đến lúc trả kết quả, p50 là 30,62 ms, p95 là 43,37 ms, p99 là 59,15 ms. Số đo gồm dựng lại chỉ mục, không tính lấy dữ liệu sàn hay mã hóa tiêu đề.
- [stream_replay.py](stream_replay.py) phát cập nhật cách nhau 80 ms, mỗi chu kỳ thứ năm giảm còn 3 ms giữa hai thao tác. Trong 8,46 giây, 257 phản hồi hợp lệ đi qua ít nhất một lần đổi phiên bản. Ba yêu cầu gặp thay đổi cả ba lượt thử nên nhận lỗi `UnstableCatalog`, không trả danh sách giao dịch. Số lượt đọc phụ thuộc máy và lịch thực thi các luồng.
- [PublicMatches](public_matches.py) đọc phiên bản và ứng viên trong cùng một giao dịch SQLite. Nếu bản ghi đã bị luồng khác thay trong lúc tính, kết quả tính chậm không ghi đè bản đó. Sau khi xét hiển thị, chương trình kiểm tra lại danh mục và trả thêm `catalog_version`, `retries`. Khi tích hợp, bên gọi cần xử lý lỗi danh mục biến động như dịch vụ tạm thời chưa sẵn sàng và ẩn thao tác giao dịch.

**Phạm vi đảm bảo.** Với mỗi phản hồi, đối chứng NumPy dựng lại từ bản ghi nguồn đúng phiên bản và dùng chung quy tắc BM25, RRF, hiển thị. So sánh top 3, chế độ hiển thị, mã hợp đồng, mã sự kiện, lý do và giá. Phiên bản được xác nhận tại lần kiểm tra cuối trong yêu cầu. Trạng thái vẫn có thể đổi sau đó. Phép thử này chưa kiểm chứng nguồn giá thật, nhiều tiến trình, tải dài hạn hay cập nhật liên tục trên 20.000 mã.

### Độ phủ theo danh mục

[Phép đo](coverage_replay.py) cố định 1.200 tin, cùng mốc V2, Granite CPU theo lô và chỉ dùng tiêu đề ở cả ba phạm vi. 500 mã đầu lấy theo thứ tự V2 như lần thử HTTP. Tập này không đại diện cho toàn bộ Kalshi. Cột sự kiện và cột trực tiếp là hai chế độ hiển thị loại trừ nhau.

| Danh mục | Chỉ hiện sự kiện | Hiện kèo trực tiếp | Không hiện | Tỷ lệ có gợi ý |
|---|---:|---:|---:|---:|
| 500 Kalshi | 12 | 0 | 1.188 | 1,00% |
| 5.226 Kalshi | 31 | 0 | 1.169 | 2,58% |
| 20.000 cả hai sàn | 123 | 18 | 1.059 | 11,75% |

**Trong 49 tin có ít nhất một mã được chấm nhãn 2**, đếm số tin còn tìm được ít nhất một mã như vậy qua từng bước. Đây là số đã xác nhận theo nhãn hiện có. Các ứng viên chưa chấm vẫn chưa biết đúng hay sai.

| Danh mục | Có trong danh mục | Có trong top 30 | Có trong top 3 | Hiện đúng mã |
|---|---:|---:|---:|---:|
| 500 Kalshi | 3 | 3 | 2 | 0 |
| 5.226 Kalshi | 9 | 9 | 8 | 0 |
| 20.000 cả hai sàn | 49 | 47 | 43 | 5 |

[Chi tiết quyết định](../../../output/news-market-matching/similarity-search/coverage-20261215T174956.646417Z/coverage.json) trên 20.000 mã cho thấy 5/49 tin hiện đúng kèo, 26 tin chỉ hiện sự kiện và 18 tin không hiện gì. Trong 18 tin có kèo trực tiếp trên toàn bộ 1.200 tin, 13 tin chưa được duyệt. Vì vậy chưa thể dùng 5/18 làm độ chính xác. Với đúng 128 tin của bài đo cache, số tin có gợi ý lần lượt là 1, 4 và 30 khi mở rộng danh mục.

**Nguyên nhân bỏ sót.** Trong 44 tin chưa hiện đúng mã, 2 tin không có mã nhãn 2 đã biết trong top 30. Xét mã nhãn 2 xếp cao nhất ở 42 tin còn lại, các lý do phổ biến nhất là thiếu thông tin kỳ hạn (`needs_period`, 11), chỉ khớp bối cảnh (`context_only`, 10) và chưa xác định được chủ thể chung (`no_subject`, 9). Kết quả 43/49 dùng tiêu đề và Granite CPU theo lô. Mốc 44/49 ở S0 dùng thêm mô tả và vector V2 đã lưu nên chưa thể quy chênh lệch riêng cho mô tả.

**Bước kế tiếp.** Duyệt độc lập 13 tin hiện kèo chưa có nhãn, kiểm tra các trường hợp thiếu kỳ hạn và chủ thể trước khi đổi [quy tắc hiển thị](../news-market-matching/ABSTENTION.md). Giữ tách biệt gợi ý sự kiện và kèo trực tiếp. S4 vẫn cần tìm ngược cho mã mới, hàng đợi bền vững và đo độ trễ cập nhật trước khi thử trên Discover.

### Tái tạo

Từ thư mục `research/similarity-search`, dùng Python 3.12 và các tệp V2 cục bộ. Ví dụ tạo môi trường riêng bằng uv.

```sh
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt
export HF_HUB_OFFLINE=1 PYTHONHASHSEED=0 OMP_NUM_THREADS=1
export VECLIB_MAXIMUM_THREADS=1 OPENBLAS_NUM_THREADS=1
.venv/bin/python -B -m unittest -v
.venv/bin/python -B benchmark.py --seed 23 --repeats 3 --rebuild 1
.venv/bin/python -B http_replay.py
.venv/bin/python -B cache_replay.py
.venv/bin/python -B filter_replay.py
.venv/bin/python -B continuous_replay.py --cycles 100 --workers 8
.venv/bin/python -B stream_replay.py
COVERAGE_DIR=$(.venv/bin/python -B coverage_vectors.py)
.venv/bin/python -B coverage_replay.py "$COVERAGE_DIR"
```

- [dataset.py](dataset.py) kiểm tra manifest, nhãn, thứ tự ID, mã nguồn tính điểm, checkpoint, tokenizer và hash của ma trận FP32. Dùng khóa khối của `v2_run.matrix` ở chế độ chỉ đọc. Khi thiếu khối hoặc sai hash, chương trình dừng. Cần có cả thư mục `benchmark-v2` gồm `review`, `reviewed`, `stage4`, `weights`, `run`, `vectors` và checkpoint Granite trong `output/news-market-matching/checkpoints`.
- [exact_search.py](exact_search.py) phân xử hòa điểm bằng ID, lấy thêm hàng nếu hòa tại vị trí K. Store dựng danh mục mới ở luồng nền, kiểm tra phiên bản và checksum trước khi đổi. [Kiểm thử](test_similarity.py) bao gồm yêu cầu đang đọc, phiên bản lặp, checksum sai, tiêu đề trùng, vector lỗi, danh mục rỗng và kèo vừa đóng. Lọc cuối chỉ loại mã hết hạn, chưa bù ứng viên thay thế như S3.
- [benchmark.py](benchmark.py) ghi từng lần chạy vào `output/news-market-matching/similarity-search/<run_id>/`. Xem `manifest.json`, `ids.json`, `metrics.csv`, `disagreements.csv`, `REPORT.md` và `per-query.jsonl`. Thứ hạng tính từ 1 theo thứ tự mảng. Chỉ lượt đo đầu lưu danh sách ứng viên, các lượt sau đối chiếu lại và lưu thời gian. Dùng `--rebuild N` để dựng lại cho N tin đầu mỗi lượt.
