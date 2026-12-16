# BunnyWallet · Ghép tin với kèo Kalshi và Polymarket

[Kết quả tổng hợp trên GitHub](research/news-market-matching/results/README.md) · [Hướng dẫn chạy](research/news-market-matching/README.md)

**Kế hoạch sau V3** được tách thành ba hướng có thể thực hiện độc lập.

| Hướng | Việc bắt đầu |
|---|---|
| [Tối ưu ghép tin với sự kiện và hợp đồng](research/news-market-matching/MATCHING_OPTIMIZATION.md) | Rà nhãn, đồng nhất đầu vào với Discover và thử xếp lại top 30 |
| [Phân loại và lọc chủ đề News và Market](research/topic-filtering/README.md) | Duyệt độc lập T4 `market_only` cho bộ lọc Market. Giữ T0 cho News và giữ nguyên xếp hạng ghép tin |
| [Tìm kiếm tương đồng ở quy mô lớn](research/similarity-search/README.md) | [Đã tích hợp cục bộ vào Discover](research/similarity-search/RESULTS.md). Tiếp theo đo tải dài hạn với danh mục thay đổi và thử đến một triệu bản ghi |

Các liên kết đến `../output/` chỉ mở được trên máy có bộ dữ liệu tương ứng.

**15/12/2026 · Thử nghiệm trả rỗng.** [Báo cáo và bản xem thử](research/news-market-matching/ABSTENTION.md). Đã tách ba mức hiển thị và đo trước, sau khi lọc. Chưa đạt mục tiêu Hit@3 trực tiếp. Cần cải thiện độ phủ và xác minh mẫu âm trước khi đổi mặc định.

**15/12/2026 · Giai đoạn 5, chạy thử Discover.** Đã khóa hai phương pháp và tạo tập V3 có 57 tin ngẫu nhiên, 29 tin bất đồng. Đã nhận đủ 86 lượt duyệt. Có 41 tin tính được điểm, 45 tin thiếu dữ liệu. Mức tăng nDCG@3 của weighted_only trên nhóm ngẫu nhiên là 0,0084, khoảng 95% chứa 0. [Phân tích V3 cục bộ](../output/news-market-matching/benchmark-v3/reviewed/95614915026560d6/ASSESSMENT.md). Đã kiểm tra chế độ chạy song song cục bộ của API, mặc định tắt. Chưa chuyển cách hiển thị và chưa chọn ngưỡng trả rỗng. [Duyệt V3](../output/news-market-matching/benchmark-v3/review/blind.html) · [Báo cáo](../output/news-market-matching/benchmark-v3/REPORT.md) · [Cách chạy](research/news-market-matching/STAGE5.md)

**15/12/2026 · Giai đoạn 4, thử nghiệm trên tập phát triển.** Đã đo 14 cấu hình trên 86/120 tin đủ nhãn. BM25 tăng trọng số tên riêng ghép Granite đạt nDCG@3 là 0,8209, so với 0,8082 của BG. Cả hai tìm thấy kèo trực tiếp trong top 3 ở 44/49 tin. Đưa `weighted_only` vào vòng kiểm định theo thời gian, giữ luồng Discover hiện tại. Còn thiếu tập test độc lập và mẫu không có kèo để chốt ngưỡng. [Báo cáo](../output/news-market-matching/benchmark-v2/stage4/REPORT.md) · [Cách chạy](research/news-market-matching/STAGE4.md)

**14/12/2026 · V2 đa chủ đề.** Đã thu 1.200 tiêu đề tiếng Anh, 20.000 hợp đồng và chạy 8 cấu hình. Mỗi chủ đề có 20 tin ưu tiên. Giữ mô hình gốc cho tới khi có điểm trên nhãn tin thật, kiểm tra lỗi theo chủ đề và có tập độc lập theo thời gian. Các mục tiêu pilot bên dưới ghi lại thiết kế V1. [Duyệt V2](../output/news-market-matching/benchmark-v2/review/assisted.html) · [Báo cáo V2](../output/news-market-matching/benchmark-v2/REPORT.md) · [Cách chạy](research/news-market-matching/V2.md)

**Pilot V1 · Đã nhận 24 lượt duyệt có hỗ trợ.** Đã chạy bộ chấm cho tám phương pháp trên nhãn tạm của 47 văn bản tiếng Anh và trên 18 câu kiểm thử riêng. Danh sách duyệt có 5.407 cặp ở 94 lượt tra cứu. [Duyệt 24 tin có gợi ý](../output/news-market-matching/benchmark-v1/benchmark/assisted.html) · [Duyệt độc lập](../output/news-market-matching/benchmark-v1/benchmark/review.html) · [Báo cáo benchmark](../output/news-market-matching/benchmark-v1/benchmark/BENCHMARK_REPORT.md)

**Giai đoạn 2** · Đã xác minh 752 bảng xếp hạng qua lần chạy lại offline. [So sánh top 3](../output/news-market-matching/benchmark-v1/runs/pilot-2026-12-14-cpu/compare.html) · [Báo cáo truy xuất](../output/news-market-matching/benchmark-v1/RETRIEVAL_REPORT.md)

**Tiến độ giai đoạn 1** · Đã rà 15 URL X, thu 2.546 ticker, bốn snapshot và 47 đầu vào tiếng Anh từ tiêu đề, thông cáo. Có thể bắt đầu thử truy xuất. Chưa có snapshot đủ căn cứ cho phép thử B tại giờ đăng của các bài pilot. [Báo cáo dữ liệu](../output/news-market-matching/benchmark-v1/PILOT_REPORT.md) · [Bộ thu và hướng dẫn chạy](research/news-market-matching/README.md)

## 1. Mục tiêu nghiên cứu

Khi người dùng mở một bài tiếng Anh trong Discover, BunnyWallet tìm tối đa ba kèo Kalshi còn mở, kèm điều kiện YES, thời hạn và chi tiết trong bài có liên quan. Nếu bài chỉ xác định được sự kiện, giao diện có thể mở danh sách các ngưỡng của sự kiện đó. Nếu thiếu căn cứ, hệ thống có thể trả rỗng.

**Quyết định chính** là dùng nguyên trọng số và tokenizer của ba bi-encoder đã huấn luyện. Bi-encoder mã hóa bài đăng và hợp đồng độc lập thành vector. Nhờ đó có thể tính trước vector cho catalog và chỉ mã hóa bài mới một lần cho mỗi model. BM25 tìm theo từ khóa tiếng Anh, chạy song song với tìm kiếm vector. Phiên bản đầu bỏ các bước tự train, fine-tune, sinh nhãn bằng LLM và gọi LLM để xếp hạng.

Ba câu hỏi cần trả lời bằng thực nghiệm

1. Với cùng bài và catalog, model nào tìm đúng **ticker** tốt nhất khi cách diễn đạt khác nhau? Model nào hay nhầm kỳ, đơn vị hoặc ngưỡng?
2. Khi thêm BM25 vào từng model, ba vị trí đầu có tốt hơn cả BM25 chạy riêng và model đó chạy riêng không? Mức cải thiện có xứng với thời gian và bộ nhớ tăng thêm không?
3. Khi nào nên hiện một kèo, chỉ hiện sự kiện, hoặc không hiện gì? Bao nhiêu bài có kèo đúng bị bỏ qua khi giảm tỷ lệ gợi ý sai?

Đóng góp của đề tài nằm ở bộ dữ liệu có mốc thời gian, nhãn do người đọc điều khoản xác nhận, phép so sánh có đối chứng và luồng tìm kiếm trong ví. Điểm liên quan không biểu thị xác suất YES, chiều giao dịch hay lợi nhuận. Việc chọn tỷ trọng rổ vẫn thuộc [bộ tính danh mục](lib/composer.ts) theo [đặc tả sản phẩm](BUNNYWALLET_PRODUCT_SPEC.md).

## 2. Điểm xuất phát và phạm vi dữ liệu

| Dữ liệu hiện có | Dùng vào việc gì |
|---|---|
| [30 bài X](../output/news-market-matching/pilot-posts.csv) và [nhật ký chọn bài](../output/news-market-matching/pilot-x-source-selection.md) | 15 bài Anh, 15 bài Việt. CSV lưu URL, ID, giờ suy từ ID và ghi chú biên tập bằng tiếng Việt. Cần thu văn bản gốc được phép dùng trước khi tính embedding. |
| [Bảng nguồn đối chiếu](../output/news-market-matching/pilot-reference-articles.csv) và [nhật ký nguồn](../output/news-market-matching/pilot-source-selection.md) | Kiểm tra ngày công bố, kỳ dữ liệu, các bước lập pháp. Tách nguồn đối chiếu khỏi văn bản truy vấn. |
| [Archive quý IV](../output/senthos-reproduction/kalshi-cohort-2026-q4/market-selection.json) và [kiểm kê điều khoản](../output/news-market-matching/kalshi-q4-pilot-archive-audit.md) | 264 ticker, trong đó có 143 ticker CPI/Fed. Metadata thu muộn, thiếu lịch sử trạng thái và một số điều khoản cần xác minh. Chính trị năm 2025 cần catalog riêng đúng thời điểm. |
| [API hiện tại](app/api/related-markets/route.ts) và [rankMarkets](lib/related-markets.ts) | API lấy trang đầu tối đa 500 market mỗi truy vấn, bổ sung series theo chủ đề, lọc bằng từ khóa rồi có thể gọi Claude. Bộ tách từ hiện tại bỏ số đứng riêng. Giữ thuật toán từ khóa làm đối chứng, tắt Claude trong thí nghiệm. |

### Kiểm kê riêng 15 nguồn tiếng Anh

| Cụm pilot | ID | Có ứng viên còn mở khi đăng | Đã qua giờ đóng hoặc phân xử trong phạm vi đã tra |
|---|---|---:|---:|
| CPI Mỹ tháng 11/2026 | X-CPI-06…10 | 2 | 3 |
| FOMC ngày 09/12/2026 | X-FED-06…10 | 2 | 3 |
| H.R. 5371 và thời lượng đóng cửa chính phủ Mỹ năm 2025 | X-POL-06…10 | 5 | 0 |
| **Tổng** | **15** | **9** | **6** |

Chín bài có ứng viên theo thời gian vẫn cần đọc để biết có khớp hay không. Sáu bài còn lại giúp thử tình huống kèo cũ đã đóng. Phạm vi chính trị mới kiểm tra ba ngưỡng 42, 43 và 44 ngày. Tránh dùng các con số này làm nhãn đúng hoặc nhãn âm.

**Phạm vi chính là EN → EN.** Giữ 15 bài tiếng Việt để thử riêng VI → EN với BGE-M3 sau khi hoàn thành vòng tiếng Anh. Tách kết quả theo ngôn ngữ. Nếu thử dịch, ghi rõ nguồn bản dịch và đo thành một cấu hình riêng.

## 3. Kiến trúc và các cấu hình thử nghiệm

    Catalog Kalshi theo thời điểm
        → chuẩn hóa điều khoản → một tài liệu cho mỗi phiên bản ticker
        → chỉ mục BM25 tiếng Anh + ma trận vector riêng cho từng model

    Bài đăng + thời điểm tra cứu
        → chọn đúng phiên bản catalog và phạm vi tra cứu
        ├─ BM25 lấy tối đa 50 ticker có điểm dương
        └─ bi-encoder mã hóa bài → tìm tối đa 50 vector gần nhất
        → hợp nhất thứ hạng bằng RRF → giữ 30 ứng viên
        → kiểm tra kỳ, biến số, điều kiện và mức đủ căn cứ
        → tối đa 3 kèo, chỉ hiện sự kiện, hoặc trả rỗng

### 3.1. Chọn checkpoint

| Mã | Checkpoint đã huấn luyện | Cách chạy đề xuất | Vai trò |
|---|---|---|---|
| R | [sentence-transformers/msmarco-roberta-base-ance-firstp](https://huggingface.co/sentence-transformers/msmarco-roberta-base-ance-firstp) | 768 chiều, tối đa 512 token. Dùng pipeline đầy đủ của checkpoint, tích vô hướng trên vector gốc. | RoBERTa đã học truy xuất với ANCE. Dùng bản chuyên tìm kiếm để so sánh. |
| G | [ibm-granite/granite-embedding-english-r2](https://huggingface.co/ibm-granite/granite-embedding-english-r2) | 149 triệu tham số, 768 chiều, tối đa 8.192 token. Chuẩn hóa L2 rồi tính tích vô hướng tương đương cosine. | Thử đầu tiên cho tiếng Anh. IBM giới thiệu R2 thay cho [bản 125M](https://huggingface.co/ibm-granite/granite-embedding-125m-english). |
| M | [BAAI/bge-m3](https://huggingface.co/BAAI/bge-m3) | 1.024 chiều, tối đa 8.192 token. Dùng dense vector chuẩn hóa L2, cosine. | Đối chứng đa ngôn ngữ. Tắt sparse và ColBERT để đo riêng đóng góp của BM25. |

Chạy từng model độc lập bằng Python, Sentence Transformers hoặc thư viện theo model card. Ghim revision, phiên bản thư viện, tokenizer, pooling, prompt, giới hạn token, kiểu số và thiết bị. Kiểm thử trên vài cặp mẫu để phát hiện vector rỗng, sai số chiều, chuẩn hóa sai hoặc đọc nhầm index. Dùng cùng văn bản ngắn cho cả ba, giới hạn 512 token mỗi đầu ở vòng chính, ghi tỷ lệ bị cắt theo tokenizer. Đo lợi ích điều khoản dài riêng nếu cần.

### 3.2. Biểu diễn dữ liệu và tìm kiếm

- **Truy vấn** dùng nguyên phần văn bản người đọc thấy ở thời điểm đánh giá. Chuẩn hóa Unicode, khoảng trắng, URL và ký hiệu định dạng. Giữ phủ định, số, tên riêng và ngày. Không đưa ghi chú, nhãn sự kiện, danh sách ticker ứng viên, kết quả hoặc bài báo đối chiếu vào truy vấn. Nếu website có ngữ cảnh chủ đề thật, đo thêm một vòng có ngữ cảnh cho tất cả phương pháp.
- **Tài liệu** gồm tiêu đề sự kiện, câu hỏi, điều kiện YES, kỳ tham chiếu, ngưỡng, đơn vị, hạn và nguồn phân xử nếu được xác minh. Đặt điều kiện phân biệt các ticker cạnh nhau ở đầu văn bản. Ticker là ID. Tạo tài liệu từ catalog độc lập với câu truy vấn. Lưu toàn bộ điều khoản riêng cho người gán nhãn.
- **BM25 tiếng Anh** bắt đầu với k1 = 1,2 và b = 0,75. Viết thường, tách từ tiếng Anh, giữ `not`, `before`, `after`, `>`, `>=`, `4.25%`, `25bps`, `YoY`, `MoM`, `H.R. 5371`. Kiểm thử token trước khi chạy. Thử riêng từ điển đồng nghĩa như `FOMC ↔ Federal Open Market Committee` trên dev. Không gộp mức lãi suất với mức thay đổi lãi suất.
- **Vector** dùng NumPy với float32, tìm chính xác trên toàn bộ tài liệu hợp lệ. Lưu ma trận và bảng ánh xạ hàng → doc_id theo revision và hash văn bản. Chỉ mã hóa lại hợp đồng đổi nội dung. Trên M1 Pro 16 GB chạy lần lượt từng model, thử CPU và MPS nếu tương thích. Chỉ thử index gần đúng khi tìm chính xác vượt ngân sách độ trễ, sau đó đo số ứng viên bị mất.
- **Hợp nhất** dùng [Reciprocal Rank Fusion](https://www.elastic.co/guide/en/elasticsearch/reference/current/rrf.html). Với thứ hạng bắt đầu từ 1, tính `RRF(d) = Σ 1 / (60 + rank_i(d))` trên các nhánh có d. Vắng mặt đóng góp 0. Hòa điểm thì dùng doc_id tăng dần. Ví dụ đứng thứ 2 ở BM25 và thứ 1 ở vector được `1/62 + 1/61`. Luôn giữ điểm và thứ hạng gốc để phân tích lỗi.
- **Kiểm tra sau truy xuất** chỉ loại mâu thuẫn xác định được như sai tháng tham chiếu, sai đơn vị hoặc khác biến cố. Thiếu ngưỡng thì kiểm tra xem chỉ nên hiện sự kiện. Đặt ngưỡng hiển thị theo từng cấu hình trên dev, dựa vào điểm gốc kèm bằng chứng. RRF luôn có thể cho ra hạng nhất dù mọi kết quả đều kém. Không dùng riêng hạng nhất để quyết định hiển thị.

### 3.3. Ma trận đối chứng cố định

| Lần chạy | Phương pháp | Câu hỏi |
|---|---|---|
| K | rankMarkets với context rỗng và cùng catalog đầu vào | Luồng từ khóa cũ tìm được gì từ chính bài? |
| B | BM25 tiếng Anh | Tìm kiếm từ khóa có trọng số đạt mức nào? |
| R, G, M | Từng bi-encoder riêng | Mức đóng góp của biểu diễn ngữ nghĩa là bao nhiêu? |
| BR, BG, BM | BM25 + lần lượt R, G, M qua RRF | Hai nhánh bổ sung cho nhau ở nhóm lỗi nào? |

Đây là **8 cấu hình**. Đo trước bước kiểm tra điều kiện để so retriever, sau đó chạy lại với cùng quy tắc kiểm tra để chấm trải nghiệm cuối. Mọi cấu hình nhận cùng tập tài liệu hợp lệ và cùng phiên bản bài. Tách kiểm thử bổ sung tiêu đề đơn thuần so với tiêu đề kèm điều khoản. Khi triển khai chỉ cần nạp một cấu hình đã chọn.

## 4. Thu thập và đóng băng benchmark

### 4.1. Tách hai bài toán theo thời điểm

| Phép thử | Catalog cho từng bài | Kết quả mong đợi |
|---|---|---|
| A · Tìm đúng sự kiện và hợp đồng | Tập hợp đồng trong phạm vi nghiên cứu đã xuất hiện trước hoặc tại mốc truy vấn, cho phép kèo đã đóng. Gắn cờ riêng bản dựng lại từ metadata muộn. | Biết bài nói về sự kiện và điều kiện nào, kể cả bài đưa tin sau công bố. |
| B · Discover có thể hiện kèo nào | Chỉ dùng phiên bản đã được xác minh tại `as_of`, đang hoạt động, `open_at <= as_of < close_at`, chưa dừng hoặc phân xử. | Chọn đúng kèo còn mở hoặc từ chối. Đây là phép thử chính để chọn cấu hình cho website. |

Mặc định replay lấy `as_of = published_at_utc`. Khi mở bài cũ trên website, dùng giờ mở bài để kiểm tra catalog và trạng thái hiện tại, giữ giờ đăng để hiểu cụm “next meeting”. Lọc phạm vi trước khi lấy top K ở cả hai nhánh, tính thống kê BM25 trên đúng tập tài liệu đó. Giá, kết quả và thông tin cập nhật sau mốc được tách khỏi đầu vào. Mẫu dựng lại chưa chứng minh được lịch sử điều khoản chỉ dùng cho phân tích phụ của A.

### 4.2. Quy trình lấy dữ liệu

1. Rà 15 URL tiếng Anh, ghi nguồn, phiên bản, giờ đăng, giờ sửa và quyền lưu văn bản. Dùng nội dung gốc được phép xử lý. Nếu thiếu, đánh dấu `missing_text` và tìm bài thay thế có nguồn gốc rõ ràng từ thông cáo BLS, Fed, hồ sơ Quốc hội hoặc nguồn tin được phép. Báo riêng bài mạng xã hội và văn bản chính thức. Không tự viết lại bài từ ghi chú để tính điểm.
2. Ưu tiên thu **từ bây giờ** các snapshot định kỳ và lúc nhận bài. Đọc hết phân trang [markets](https://docs.kalshi.com/api-reference/market/get-markets), lưu từng lần thu với giờ UTC và phạm vi. Đối chiếu archive cũ với [historical markets](https://docs.kalshi.com/api-reference/historical/get-historical-markets). Nếu không chứng minh được trạng thái ở mốc cũ, giữ `unknown`. Đặt giới hạn tuổi snapshot trước khi chạy B và ghi các khoảng trống.
3. Mở rộng catalog với các kỳ kế cận, series dễ nhầm và nhóm khác đang tồn tại cùng mốc. Định nghĩa trước danh sách series, ngày, loại hợp đồng, trạng thái và phạm vi chính trị. Không giới hạn bằng `candidate_event_tickers` của từng bài. Kiểm tra dấu so sánh, headline/core, YoY/MoM, cận trên lãi suất và quyết định thay đổi.
4. Chọn bài theo nguồn và cửa sổ thời gian độc lập với kết quả tìm kiếm. Thu cả bài trước, sát và sau công bố, bài ngoài phạm vi và bài không nêu đủ ngưỡng. Lưu riêng tập tình huống chủ động chọn để thử lỗi khó. Không dùng tỷ lệ của tập này để suy ra tần suất lỗi ngoài thực tế.
5. Gộp bài trùng URL, bản đăng lại, bản dịch và nội dung gần giống. Nhóm theo biến cố thực tế, ví dụ cùng kỳ CPI gồm cả YoY và MoM. Bài nối nhiều biến cố được gộp cùng nhóm hoặc đưa ra tập chẩn đoán riêng để tránh rò rỉ.

### 4.3. Cấu trúc theo BEIR, bổ sung snapshot và nhãn cấp bài

Lấy [BEIR, mục 3 và 6](https://arxiv.org/html/2104.08663v4) làm cơ sở cho cấu trúc truy vấn, tài liệu, nhãn và kiểm soát thiên lệch khi chọn cặp để chấm. Dự kiến đặt mã ở `research/news-market-matching/` trong website, dữ liệu ở `../output/news-market-matching/benchmark-v1/`. Giữ nguyên các CSV nguồn.

| Tệp dự kiến | Nội dung tối thiểu |
|---|---|
| `sources.jsonl` | source_id, URL, nguồn, phạm vi sử dụng, giờ thu, phiên bản và checksum nếu lưu được. |
| `queries.jsonl` | _id, text, language, published_at, as_of, source_id, snapshot_id. Một lần tra cứu có một ID. |
| `corpus.jsonl` | _id = ticker + phiên bản điều khoản, title, text, event_ticker, series, điều kiện có cấu trúc, giờ mở, đóng và thời điểm quan sát. |
| `snapshots.jsonl` | snapshot_id, observed_at, phạm vi, danh sách doc_id, trạng thái, nguồn xác minh, độ phủ và lý do thiếu. Mỗi ticker có tối đa một phiên bản tại một mốc. |
| `judgments.jsonl` | query_id, doc_id, grade, trạng thái duyệt, đoạn bằng chứng, lý do và người duyệt. Lưu riêng liên kết cấp sự kiện. |
| `qrels/{A,B}/{dev,test}.tsv` | Ba cột query-id, corpus-id, score. Xuất từ cặp đã duyệt, giới hạn theo tập tài liệu của từng phép thử. |
| `reviews.jsonl` | query_id, track, event_id chuẩn nếu có, trạng thái cấp bài, phạm vi đã soát, missing_reason. Chỉ bộ chấm được đọc nhãn chuẩn. |
| `splits.json`, `manifest.json` | Nhóm sự kiện, hash, phiên bản quy tắc, mốc chia, số bài, số ticker, tình trạng thiếu và số cặp đã chấm. |
| `runs/<run_id>/` | Cấu hình, revision, log môi trường, xếp hạng trước và sau lọc, quyết định hiển thị, metric từng truy vấn, bảng tổng hợp và báo cáo lỗi. |

## 5. Xây nhãn chuẩn cho bài và ticker

### 5.1. Hướng dẫn người gán nhãn

Đọc bài, câu hỏi và điều khoản phân xử. Ghi đoạn văn bản hỗ trợ, đối tượng, kỳ, biến số và đơn vị trước khi gán nhãn. Một bài có thể đúng với nhiều ticker. Việc bài dự báo YES hay phản bác YES đều có thể tạo liên kết trực tiếp.

| Điểm | Tiêu chí | Ví dụ minh họa giả định |
|---|---|---|
| 2 · Trực tiếp | Bài nêu đúng biến cố, kỳ và thông tin đủ để đối chiếu điều kiện cụ thể. | “The Fed will raise rates by 25 bps at its December 2026 meeting.” khớp với câu hỏi tăng đúng 25 bps tại kỳ đó. |
| 1 · Gián tiếp | Có thông tin liên quan cụ thể, giải thích được bước trung gian hoặc chỉ xác định được nhóm ngưỡng. | Hạ viện thông qua dự luật cấp ngân sách có liên quan đến thời lượng đóng cửa. Cần thêm bước ký luật và đối chiếu thông báo theo điều khoản. |
| 0 · Không khớp | Sai sự kiện, kỳ, đối tượng, biến số hoặc chỉ có từ khóa chung. | Dự báo CPI lõi theo tháng và kèo CPI toàn phần theo năm, khi bài không nói thêm về chỉ số toàn phần. |
| Chưa chấm hoặc thiếu căn cứ | `unjudged` cho cặp chưa đọc, `unknown` cho cặp đã đọc nhưng thiếu dữ liệu. | Điều khoản khuyết dấu so sánh. Giữ ngoài qrels cho đến khi xử lý xong. |

**Quy tắc nhiều ngưỡng.** Nếu bài chỉ nêu “November CPI” thì có thể liên kết cấp sự kiện, chưa đủ căn cứ để chọn một ticker cụ thể. Nếu bài dự báo rõ CPI toàn phần YoY 3,1% kỳ tháng 11/2026, nhiều hợp đồng so sánh cùng biến số đó có thể cùng đạt 2, kể cả ngưỡng trên 3,1%. Ghi nhận từng ticker hợp lệ. Nếu bài chỉ nhắc đích danh một ngưỡng và không nêu giá trị dự báo, ưu tiên đúng điều kiện được nêu. Đánh giá đa dạng sự kiện riêng để ba ngưỡng gần nhau không chiếm hết giao diện.

**Trạng thái cấp bài cho từng phép thử**

- `direct` khi có ít nhất một ticker đạt 2 trong phạm vi hợp lệ.
- `related_only` khi chỉ xác nhận được sự kiện hoặc liên hệ gián tiếp. Kỳ vọng giao diện hiện sự kiện nếu có căn cứ, không tự chọn ngưỡng.
- `no_match` khi đã soát đủ phạm vi và không có liên hệ phù hợp. Một bài khớp ở A vẫn có thể là `no_match` ở B sau giờ đóng.
- `unknown` khi thiếu văn bản, thiếu snapshot, chưa đủ độ phủ hoặc còn bất đồng có thể đổi kết luận. Báo số lượng và nguyên nhân, loại khỏi mẫu số chất lượng chính.

### 5.2. Chọn cặp để chấm và kiểm soát thiên lệch

1. Pilot ưu tiên soát toàn bộ ticker cùng cụm và các kỳ dễ nhầm. Với kỳ có nhiều ngưỡng, cho người duyệt xác nhận cả dải điều kiện cùng lúc rồi lưu từng cặp.
2. Vòng mở rộng lấy hợp top 10 của cả tám cấu hình trước và sau kiểm tra, thêm các ticker do người đọc tìm độc lập, cùng series sai kỳ, gần ngưỡng và mẫu ngẫu nhiên ngoài top. Gộp trùng, trộn thứ tự, ẩn tên model và điểm.
3. Chấm độc lập hai lượt cho ít nhất 20% mẫu và toàn bộ ca bất đồng quan trọng. Ghi tỷ lệ đồng thuận, weighted Cohen’s kappa khi có hai người và lý do phân xử. Nếu chỉ có một người, ghi rõ đây là soát lặp.
4. Trước khi báo nDCG@10, soát đủ top 10 của mọi cấu hình được so sánh. Nếu còn thiếu, báo Judged@10 và tách truy vấn chưa đủ nhãn. Khi thêm model mới, chấm bổ sung kết quả mới, tăng phiên bản qrels và chạy lại các đối chứng trên cùng bộ nhãn.
5. Chỉ gọi Recall@30 là đầy đủ ở các truy vấn đã kiểm kê hết tập ticker đúng. Với nhãn lấy từ hợp kết quả, báo recall theo nhãn đã biết và độ phủ gán nhãn. Tìm thủ công trước khi kết luận một bài không có kèo.

### 5.3. Quy mô và chia tập

| Vòng | Mục tiêu đề xuất | Điều kiện chuyển tiếp |
|---|---|---|
| Pilot | Rà 15 nguồn tiếng Anh, giữ đủ báo cáo cả ca thiếu. | Chạy thông suốt từ văn bản hợp lệ đến bảng điểm thử, có ví dụ cho từng loại lỗi. Pilot chỉ dùng để sửa quy trình. |
| Dev | Khoảng 60–100 bài mới, ít nhất 8 cụm sự kiện độc lập. | Có cả ba chủ đề, ca trực tiếp, gián tiếp, không khớp và ca kèo vừa đóng. Khóa cách chuẩn hóa, cấu hình, ngưỡng và quy tắc hiển thị. |
| Test | Hướng tới 150–250 bài mới qua ít nhất 15 cụm muộn hơn dev, gồm tối thiểu 30 bài đã xác nhận không khớp trong B để kiểm tra từ chối. | Đủ điều khoản và snapshot cho B, đủ top 10 đã duyệt. Ghi số thực tế từng nhóm và khoảng bất định. |

Đây là mục tiêu lập ngân sách, chưa phải tính toán cỡ mẫu đảm bảo ý nghĩa thống kê. Đo số cặp duy nhất mỗi bài và phút mỗi cặp ở pilot để ước tính công gán nhãn. Nếu phải bổ sung ca âm để đạt số mẫu, tách phần bổ sung khỏi báo cáo tỷ lệ tự nhiên.

Chia theo **thời gian và cụm sự kiện**. Cùng kỳ, bản sao và chuỗi bài liên quan ở cùng tập. Giữ các bài đã xem khi xây quy tắc ở pilot/dev. Không cần tập train. Có thể tái sử dụng tài liệu catalog hợp lệ giữa các mốc như trong thực tế. Khóa test trước khi xem điểm, chỉ dùng dev để chọn cấu hình. Nếu sửa sau test, thu một đợt test mới.

## 6. Đo chất lượng và chọn cấu hình triển khai

### 6.1. Bảng điểm

| Câu hỏi | Chỉ số và mẫu số |
|---|---|
| Có tìm thấy ít nhất một kèo trực tiếp? | **Hit@3** và **Hit@30** là tỷ lệ bài `direct` có ít nhất một ticker điểm 2 trong top K. Báo riêng Hit@3 trước và sau quyết định hiển thị. Khi từ chối một bài `direct`, tính là trượt ở bước sau. |
| Bỏ sót bao nhiêu kèo đúng? | **Recall@30** tính số ticker điểm 2 tìm được trong top 30 chia tổng ticker điểm 2 của từng bài, rồi lấy trung bình trên bài `direct`. Một bài có 4 kèo đúng, tìm được 1 thì Hit = 1 và Recall = 0,25. |
| Kết quả tốt có nằm trên cùng? | **nDCG@3** là chỉ số xếp hạng chính trên bài có nhãn dương, bổ sung nDCG@10. Dùng gain `2^grade − 1` và chiết khấu `log2(rank + 1)`. Tách kết quả riêng cho các bài `direct`. |
| Đúng sự kiện nhưng sai ticker? | Hit@3 cấp sự kiện sau khi gộp theo event_ticker, đối chiếu Hit@3 ticker. Đếm lỗi sai kỳ, core/headline, MoM/YoY, dấu so sánh, bps và các bước lập pháp. |
| Có gợi ý nhầm hoặc từ chối quá nhiều? | **False show rate** = số bài `no_match` vẫn hiện kèo / tổng bài `no_match`. Báo riêng tỷ lệ hiện ticker ở `related_only`, độ chính xác của ticker thực sự hiển thị, tỷ lệ bài `direct` được phục vụ và coverage toàn bộ bài đã xác minh. |
| Có đủ nhanh để dùng? | Đo p50/p95 theo bước mã hóa, tìm, hợp nhất, kiểm tra và toàn API. Ghi thời gian dựng index, dung lượng, RAM đỉnh, thiết bị, số ticker, cache và thời gian khởi động riêng. |

Tính trung bình theo bài và thêm trung bình theo cụm để một kỳ nhiều bài không lấn át kỳ khác. Luôn kèm số mẫu, số bài bị loại do thiếu dữ liệu và phân bố kích thước catalog. Báo riêng trường hợp có tối đa K ứng viên vì Hit@K lúc đó ít phân biệt được model. Không dùng thành tích top 30 trên ba ticker chính trị để chọn model.

**Ví dụ kiểm tra bộ chấm.** Giả sử có hai ticker trực tiếp, một ticker gián tiếp và các ticker còn lại đều sai. Nếu ba kết quả đầu có nhãn `[1, 0, 2]`, Hit@3 bằng 1, Recall@3 bằng 0,5 và nDCG@3 bằng `(1 + 3/2) / (3 + 3/log2(3) + 1/2) ≈ 0,464`. Nếu cả hai ticker trực tiếp đã đóng ở B, tạo lại tập đáp án hợp lệ trước khi chấm. Không phạt bộ tìm kiếm vì đã ẩn đúng kèo đóng.

Với mỗi cặp phương pháp, ghi chênh lệch trên cùng truy vấn và khoảng tin cậy 95% bằng bootstrap theo cụm sự kiện, ví dụ 2.000 lần với seed cố định. Trên pilot ba cụm chỉ mô tả lỗi. Trên test, định trước phép so chính giữa cấu hình chọn trên dev và BM25. Các so sánh còn lại phục vụ phân tích. Nếu số cụm ít hoặc khoảng còn rộng, báo chưa đủ bằng chứng.

### 6.2. Quy tắc chọn trên dev và kiểm tra trên test

1. Loại cấu hình làm lộ dữ liệu tương lai hoặc trả kèo đã đóng trong B. Với dữ liệu không đủ để xác minh trạng thái, ẩn thao tác mua.
2. Mục tiêu đề xuất sau lọc cho B là Hit@3 trực tiếp ≥ 80%, false show rate ≤ 10%, không hiện ticker riêng cho bài chỉ có căn cứ cấp sự kiện. Đo cả số tuyệt đối và khoảng bất định. Nếu không đạt, phân tích lỗi trước khi mở cho người dùng.
3. Trong các cấu hình đạt điều kiện, ưu tiên nDCG@3 tốt nhất. Nếu chênh dưới 0,02 điểm, ưu tiên hệ thống ít tốn bộ nhớ và có p95 thấp hơn. Ngân sách thử ban đầu là p95 ≤ 500 ms cho truy xuất cục bộ trên máy thử, cache truy vấn tắt, model đã nạp. Đo riêng độ trễ mạng khi kiểm tra trạng thái.
4. Chốt cấu hình và ngưỡng từ dev, chạy test đã khóa. Nếu hybrid không cải thiện rõ so với BM25 hoặc chi phí quá cao, giữ BM25 làm lựa chọn triển khai ban đầu. Nếu cả hai không đạt yêu cầu, tiếp tục chạy song song để theo dõi, chưa thay luồng mặc định.

**Mẫu báo cáo cần xuất cho từng cấu hình** gồm track, số bài hợp lệ, số cụm, Hit@3, Hit@30, Recall@30, nDCG@3/10, false show rate, coverage, lỗi sai kỳ, p95 và RAM. Kèm bảng các bài BM25 đúng nhưng vector sai, vector đúng nhưng BM25 sai, cả hai bỏ sót và RRF làm tụt kết quả đúng. Ghi nguyên nhân ở bước lấy dữ liệu, truy xuất, hợp nhất, lọc hoặc hiển thị.

## 7. Thứ tự triển khai

| Giai đoạn | Việc thực hiện | Bàn giao và cách kiểm tra |
|---|---|---|
| 1 · Pilot dữ liệu | Rà 15 nguồn EN, thu văn bản, xác minh điều khoản và dựng snapshot, bắt đầu thu catalog định kỳ. | Bảng khả dụng từng bài cho A/B, mẫu queries, corpus, snapshots. Kiểm tra ID, giờ UTC và loại thông tin tương lai. |
| 2 · Dựng truy xuất | Viết bộ đọc snapshot, tokenizer BM25, bộ tạo tài liệu, runner K/B. Thêm Granite và BG để kiểm tra đường đi đầu tiên, sau đó R, M, BR, BM. | Tám tệp xếp hạng và cấu hình tái lập. Kiểm thử số, ngày, phủ định, hòa điểm, catalog rỗng, ticker đổi điều khoản. |
| 3 · Benchmark pilot | Tạo danh sách cặp đã trộn, soát nhãn, xây bộ chấm và đọc lỗi. | Qrels, trạng thái cấp bài, chi phí gán nhãn. Kiểm tra metric bằng ví dụ tính tay, gồm nhiều đáp án, trả rỗng và thiếu nhãn. |
| 4 · Dev và test | Mở rộng nguồn theo kỳ, khóa dev/test, đo tám cấu hình, chốt ngưỡng trên dev. | Báo cáo test đã khóa, khoảng tin cậy theo cụm, chi phí và quyết định triển khai hoặc thu thêm dữ liệu. |
| 5 · Discover | Chạy dịch vụ truy xuất nội bộ song song với luồng đang dùng, soát các trường hợp bất đồng rồi mới chuyển cấu hình. | Kiểm thử bài cũ, catalog lỗi, kèo vừa đóng, không có kèo, mất dịch vụ vector và xác nhận lệnh paper. |

### Giao diện với website

- [API related-markets](app/api/related-markets/route.ts) giữ kiểm tra đầu vào. Tách đồng bộ catalog khỏi request, đọc đủ cursor và chuyển sang snapshot mới khi thu thành công. Đặt cờ chọn phương pháp, tắt nhánh Claude cho luồng mới. Khi vector lỗi, dùng BM25 trên snapshot hợp lệ. Khi catalog không đáng tin cậy, trả trạng thái thiếu dữ liệu.
- [Kiểu kết quả](lib/related-markets.ts) dự kiến bổ sung method, model_revision, snapshot_id, as_of, trạng thái hiển thị, ticker, trường khớp và lý do có thể kiểm tra. Cache theo hash bài, phiên bản catalog, cấu hình và ngưỡng. Không dùng điểm cosine hoặc RRF làm phần trăm tin cậy.
- [Màn hình bài đăng](components/post-markets.tsx) hiển thị bằng chứng từ bài và điều khoản nếu xác minh được. Với bài chỉ khớp sự kiện, dẫn đến danh sách ngưỡng để người dùng tự xem. Kiểm tra lại trạng thái, thời hạn và báo giá trước xác nhận paper. [Portfolio Builder](components/portfolio-builder.tsx) chỉ nhận liên kết đến sự kiện hoặc rổ đã duyệt.

## 8. Việc bắt đầu ngay

- [x] Kiểm kê archive và 30 nguồn X, xác định 15 nguồn EN cùng 9 trường hợp có ứng viên còn mở trong phạm vi pilot.
- [x] Tạo [bảng kiểm 15 nguồn EN](../output/news-market-matching/benchmark-v1/pilot-readiness.csv) gồm `text_available`, `version_verified`, `snapshot_verified`, `eligible_A`, `eligible_B` và lý do thiếu.
- [x] Thu snapshot mới và [văn bản thử](../output/news-market-matching/benchmark-v1/queries.jsonl). Có US-FED sau giờ đóng, RSS-monetary20261209a chỉ nêu sự kiện và RSS-orders20261204a về phê duyệt đơn của ngân hàng. Các ca này còn cần người duyệt nhãn.
- [ ] Bổ sung bài có bằng chứng phiên bản và quyền lưu văn bản X, thu snapshot đồng thời với bài mới để chấm B tại giờ đăng. Soát [thời gian RSS](../output/news-market-matching/benchmark-v1/time-review.csv) và [điều khoản mơ hồ](../output/news-market-matching/benchmark-v1/review.jsonl).
- [x] Chạy K, B, R, BR, G, BG, M và BM trên cùng catalog theo từng truy vấn. Đối chiếu lỗi nhầm kỳ, trùng từ ở điều khoản phụ, hòa điểm RRF và trường hợp thiếu căn cứ để chọn ngưỡng. [Manifest của tám cấu hình](../output/news-market-matching/benchmark-v1/runs/pilot-2026-12-14-cpu/manifest.json)
- [x] Gộp top 10 của tám cấu hình, thêm ca dễ nhầm và cùng kỳ, trộn danh sách và ẩn điểm. Xây bộ chấm, kiểm thử các ca biên và chạy báo cáo tạm. [Hướng dẫn nhập nhãn](research/news-market-matching/README.md)
- [ ] Duyệt độc lập, đối chiếu ít nhất 20% số mẫu và các ca bất đồng. Chốt hướng dẫn, qrels và công gán nhãn dev/test từ thời gian thực tế. Bổ sung tin mới có kèo mở đúng thời điểm để đánh giá khả năng tìm đúng và từ chối ở B.
