# Phân loại và lọc chủ đề cho News và Market

**Nghiên cứu cập nhật ngày 16/12/2026** · [Lộ trình chung](../../BUNNYWALLET_NEWS_MODEL_ROADMAP.md) · [Kế hoạch ghép tin với kèo](../news-market-matching/MATCHING_OPTIMIZATION.md)

**Trạng thái ngày 16/12/2026.** Đã tích hợp thử T4 `market_only` vào hộp Markets trên Discover, mặc định tắt. Xem [cách bật và kết quả trên Chrome](#website-pilot). Chưa có bằng chứng để đổi thứ hạng ghép tin với kèo. Xem [đánh giá tác động](#impact) và [phiếu duyệt độc lập](../../../output/topic-filtering/split-v1/review.csv).

**Mục tiêu** là xác định các chủ đề của từng tin và từng sự kiện thị trường để người dùng lọc nội dung trên Discover. Mỗi mục có thể thuộc nhiều chủ đề. Bộ ghép tin với kèo có thể sử dụng điểm chủ đề như một tín hiệu tùy chọn.

Ví dụ, một tin về Mỹ áp thuế lên chip Trung Quốc có thể thuộc Economy, Geopolitics và Technology. Khi người dùng lọc Technology, tin này vẫn có thể xuất hiện dù nguồn RSS đặt nó trong Economy.

## 1. Phân biệt ba cách sử dụng chủ đề

| Tác vụ | Đầu vào | Đầu ra mong muốn |
|---|---|---|
| Phân loại News | Tiêu đề, nguồn RSS, tóm tắt nếu có | Chủ đề chính, chủ đề phụ và mức phù hợp cho từng chủ đề |
| Phân loại Market | Tên sự kiện, category Kalshi hoặc tag Polymarket, series và tên hợp đồng | Nhãn theo sự kiện, dùng chung cho các hợp đồng con. Ghi nhận ngoại lệ khi hợp đồng có nội dung khác |
| Lọc trên giao diện | Nhãn đã lưu và lựa chọn của người dùng | Danh sách tin hoặc thị trường khớp chủ đề đã chọn. Bỏ chọn để trở về toàn bộ danh sách |

Giữ 12 chủ đề hiện có để đối chiếu với V2 gồm Politics, Geopolitics, Economy, Finance, Crypto, Sports, Esports, Technology, Entertainment, Weather, Science và Culture. Chủ đề con như Bitcoin, Fed hoặc NBA là trường riêng. Mục chưa đủ căn cứ có thể để trống chủ đề chính và vẫn xuất hiện ở chế độ xem tất cả.

## 2. Cách đang dùng và giới hạn

- **News.** [Danh sách nguồn RSS](../news-market-matching/v2_feeds.py) quyết định chủ đề chính trong benchmark. [Bộ luật Regex](../news-market-matching/v2_build.py) quét tiêu đề để gán chủ đề con và tối đa ba chủ đề phụ. Một nguồn tổng hợp có thể đăng tin ngoài chuyên mục.
- **Market.** Hàm [classify và refine_market](../news-market-matching/v2_build.py) ưu tiên metadata của sàn, sau đó xét tiêu đề sự kiện theo thứ tự luật. Một số series và nhãn rộng được hiệu chỉnh. Sự kiện không phân loại được có thể bị loại ngay khi dựng dữ liệu V2.
- **Thử nghiệm + Topic.** [Hàm boost](../news-market-matching/v2_review.py) xếp lại các ứng viên theo `(i + 4) / (1 + 0.4 × bonus)`. Vị trí i bắt đầu từ 0, điểm thấp đứng trước. Bonus bằng 1 khi hai chủ đề chính trùng nhau, 0,5 khi chủ đề chính của tin trùng chủ đề phụ của kèo, còn lại bằng 0. Công thức này chưa dùng chủ đề phụ của tin.
- **Website.** [Discover](../../lib/discover.ts) lọc theo danh mục và chủ đề của sự kiện biên tập. [Danh sách thị trường](../../lib/market-browser.ts) kiểm tra category. Chế độ thử nghiệm bổ sung nhãn T4 đã tính trước cho Kalshi.

### Vì sao cần giữ tìm kiếm liên chủ đề?

Trên 49 tin V2 có ít nhất một hợp đồng nhãn 2, kiểm tra xem còn hợp đồng nhãn 2 nào trong số đã chấm sau mỗi cách lọc.

| Cách chọn ứng viên | Tin còn kèo trực tiếp đã biết | Tin mất mọi kèo trực tiếp đã biết |
|---|---:|---:|
| Giữ toàn bộ danh mục | 49/49 | 0 |
| Chỉ cho phép trùng chủ đề chính | 33/49 | 16 |
| Cho phép chủ đề chính của tin trùng chủ đề chính hoặc phụ của kèo | 39/49 | 10 |

Đây là phép đo độ phủ ứng viên theo [nhãn V2 cục bộ](../../../output/news-market-matching/benchmark-v2/reviewed/aae3b2aef9dc3b0b/ASSESSMENT.md). Nó chưa đo độ chính xác của bộ phân loại hay Hit@3. Tin về G20 thuộc Politics có thể khớp một thị trường Geopolitics. Giới hạn cứng theo chủ đề chỉ áp dụng khi người dùng chủ động chọn bộ lọc trên giao diện.

## 3. Chuẩn bị dữ liệu và nhãn độc lập

- [x] **[Định nghĩa nhãn](LABELS.md).** Lập bảng mô tả, ví dụ đúng và ca dễ nhầm cho từng chủ đề. Phân biệt Economy với Finance, Politics với Geopolitics, Sports với Esports. Cho phép nhiều nhãn đúng và trạng thái thiếu thông tin.
- [x] **Dựng hai tập.** Bắt đầu từ 1.200 tiêu đề và 20.000 hợp đồng V2. Gom hợp đồng theo sàn và mã sự kiện trước khi lấy mẫu. Gom bản tin trùng nội dung và đánh dấu sự kiện tương đương giữa hai sàn. Bổ sung mẫu từ nguồn thô chưa qua Regex để đo các trường hợp bộ luật cũ bỏ sót.
- [x] **Giữ nguồn nhãn.** Lưu riêng chủ đề RSS, tag sàn và kết quả Regex. Các trường này là nhãn gợi ý. Nhãn 0/1/2 của bài toán ghép cặp chỉ mô tả quan hệ giữa tin và kèo.
- [ ] **Duyệt độc lập.** Lấy mẫu ngẫu nhiên và mẫu khó theo chủ đề, nguồn và sàn. Ẩn dự đoán khi duyệt. Người duyệt chọn các chủ đề phù hợp, có thể đánh dấu thiếu dữ liệu và không phải nhập lý do.
- [x] **Chia dữ liệu trước khi học.** Tách tập xây dựng, tập chọn ngưỡng và tập kiểm tra theo thời gian và cụm sự kiện. Giữ riêng một số nguồn RSS để kiểm tra khả năng xử lý nguồn mới. Các hợp đồng cùng sự kiện phải ở cùng tập.

## 4. Thứ tự thử nghiệm

| Vòng | Phương pháp | Cách thực hiện |
|---|---|---|
| T0 | Metadata + Regex | Tái tạo luật hiện tại và đo riêng News, Kalshi, Polymarket |
| T1 | TF-IDF + cosine | So văn bản với mô tả và ví dụ đại diện từng chủ đề. Chỉ học từ vựng trên tập xây dựng |
| T2 | Embedding + vector trung tâm | Thử Granite trước, sau đó BGE-M3. So sánh vector trung tâm chung với hai bộ riêng cho News và Market |
| T3 | KNN và hồi quy logistic đa nhãn | Khi có mẫu đã duyệt, so với các ví dụ gần nhất hoặc học một bộ phân loại nhị phân cho mỗi chủ đề |
| T4 | Kết hợp metadata và nội dung | So ba cấu hình dùng metadata, dùng văn bản và dùng cả hai. Đo riêng các mẫu có nhãn nguồn mâu thuẫn với nội dung |

**Cách làm T2.** Chuẩn hóa vector từng mẫu. Với mỗi chủ đề, lấy trung bình vector của các mẫu mang nhãn đó rồi chuẩn hóa lại. Một tin đa chủ đề được đóng góp cho nhiều nhóm. Tính cosine giữa văn bản mới và từng vector trung tâm. Chọn ngưỡng riêng cho từng chủ đề trên tập phát triển. Lấy nhãn vượt ngưỡng cao nhất làm chủ đề chính và giữ các nhãn vượt ngưỡng còn lại làm chủ đề phụ. Nếu không có nhãn đạt ngưỡng, giữ trạng thái chưa xác định. Điểm cosine là độ tương đồng, chưa được hiệu chỉnh thành xác suất.

## 5. Đánh giá và bàn giao

| Câu hỏi | Phép đo |
|---|---|
| Mô hình có bỏ sót chủ đề ít dữ liệu? | Macro-F1, precision, recall và số mẫu từng chủ đề, tách News và từng sàn |
| Một mục có nhiều chủ đề được gán đúng đến đâu? | Micro-F1, tỷ lệ khớp toàn bộ tập nhãn và tỷ lệ chưa xác định |
| Người dùng lọc có thấy đúng nội dung? | Precision và recall của danh sách theo từng bộ lọc, tỷ lệ danh sách rỗng và p95 |
| Tín hiệu chủ đề có giúp ghép tin? | Giữ nguyên bộ truy xuất và so ba chế độ tắt chủ đề, luật V2, điểm đa nhãn. Đo độ phủ kèo trực tiếp, nDCG@3 và Hit@3 |

**Đầu ra dự kiến** gồm bộ định nghĩa nhãn, hai tập đã duyệt, bảng phân chia dữ liệu, ngưỡng theo chủ đề, bảng điểm và danh sách lỗi. Mỗi dự đoán lưu `item_id`, `item_type`, `primary`, `secondary`, `subtopic`, `topic_scores`, `status` và `version`.

**Mốc so sánh** là bảng kiểm tra nhãn T0 cho cả News và Market. Ưu tiên phương pháp đơn giản nhất đạt chất lượng trên tập độc lập. Chỉ đưa điểm chủ đề vào [bộ xếp hạng](../news-market-matching/MATCHING_OPTIMIZATION.md) sau khi đo tác động riêng. Khi thiếu dữ liệu chủ đề, giữ thứ hạng gốc.

## 6. T0 ngày 15/12/2026

[Phiếu duyệt trống](../../../output/topic-filtering/t0-v1/review.csv) · [Hướng dẫn](LABELS.md) · [Bảng kiểm tra](../../../output/topic-filtering/t0-v1/audit.csv) · [Điểm thử AI](../../../output/topic-filtering/t0-v1/pilot-ai/scores.csv) · [Lỗi thử](../../../output/topic-filtering/t0-v1/pilot-ai/errors.jsonl)

[t0.py](t0.py) xác minh SHA-256 của dữ liệu và chạy lại luật V2. Chủ đề chính, phụ và chủ đề con khớp trên 1.200 tin và 20.000 hợp đồng. Bảng tính theo tin và sự kiện, mỗi sự kiện có ít nhất một hợp đồng V2 được tính một lần ở cột V2.

| Nguồn | Số mục V2 | Đa nhãn V2 | Bổ sung ngoài V2 | Trong đó T0 bỏ sót |
|---|---:|---:|---:|---:|
| News | 1.200 | 164 | 1.348 | 0 |
| Kalshi | 2.040 | 64 | 2.486 | 8 |
| Polymarket | 1.967 | 631 | 1 | 1 |

Các mục bổ sung vẫn phải qua điều kiện thời gian, trạng thái và dữ liệu bắt buộc của V2. RSS luôn cung cấp nhãn mặc định cho tin. Số 0 ở News không thể hiện độ chính xác. Hai tệp `news.jsonl` và `market.jsonl` tách gợi ý nguồn, `regex_only` trên tiêu đề và kết quả cuối. Điểm T0 là 0/1 cho từng nhãn. Mỗi sự kiện giữ danh sách hợp đồng, cờ V2 và ngoại lệ dự đoán nếu khác hợp đồng đại diện. Chưa duyệt ngoại lệ về nội dung.

### Chạy lại

Từ thư mục này, dùng Python có hỗ trợ XML và dữ liệu cục bộ ở `../../../output/news-market-matching/benchmark-v2`. Chọn thư mục đầu ra mới để giữ nguyên phiếu đã duyệt.

```sh
PY=../news-market-matching/.venv/bin/python
OUT=../../../output/topic-filtering/replay
"$PY" -m unittest test_t0
"$PY" t0.py --out "$OUT"
"$PY" score.py pilot-ai.csv --root "$OUT" --out "$OUT/pilot-ai"
```

Để chấm bản duyệt độc lập, thay `pilot-ai.csv` bằng bản sao đã điền của `review.csv` và đổi đích sang `"$OUT/human"`. Chỉ gửi phiếu trống và hướng dẫn cho người duyệt. [score.py](score.py) yêu cầu đủ mã, không lặp và nhãn hợp lệ.

### Thử quy trình bằng nhãn AI

249 mục với seed 20261215 gồm 90 mẫu ngẫu nhiên từ V2 (`random`), 9 sự kiện không được gán nhãn (`miss`), 90 mẫu đa nhãn hoặc lệch với Regex tiêu đề (`hard`) và 60 mẫu bổ sung còn lại (`raw`). Hai nhóm cuối lấy luân phiên theo chủ đề và nhà xuất bản trong từng nguồn. Tiêu đề trùng sau chuẩn hóa chỉ được lấy một lần trong cùng loại mục. Polymarket chỉ có một sự kiện ngoài V2 và đã nằm ở nhóm miss.

[pilot-ai.csv](pilot-ai.csv) là nhãn AI thử từ phiếu ẩn dự đoán, chưa được người duyệt xác nhận. Có 8 mục thiếu thông tin và 82 mục lệch ít nhất một nhãn trong 241 mục có thể chấm. Ví dụ, T0 bỏ sót câu hỏi về Tổng thư ký Liên Hợp Quốc và gán thêm Sports cho giải Valorant. Bảng dưới chỉ lấy nhóm random.

| Nguồn | Đã chấm | Khớp toàn bộ | Micro-F1 | Macro-F1 |
|---|---:|---:|---:|---:|
| News | 30/30 | 46,7% | 0,693 | 0,602 |
| Kalshi | 29/30 | 96,6% | 0,966 | 0,837 |
| Polymarket | 30/30 | 76,7% | 0,886 | 0,815 |

Macro-F1 lấy trung bình trên các nhãn có mặt trong dự đoán hoặc nhãn duyệt của mẫu được chấm. `topics.csv` ghi số mẫu, precision, recall và F1 theo nhãn. Bỏ qua `unknown` khi tính chất lượng, giữ `none` như tập rỗng. Tỷ lệ T0 chưa xác định dùng toàn nhóm. Kalshi có 1.689/2.040 sự kiện V2 mang nhãn Politics, nên mẫu nhỏ dễ thiên về bầu cử.

## 7. Chia dữ liệu và thử T1 ngày 15/12/2026

[Phiếu duyệt mới](../../../output/topic-filtering/split-v1/review.csv) · [Bảng phân chia](../../../output/topic-filtering/split-v1/splits.csv) · [Các cặp đối chiếu](../../../output/topic-filtering/split-v1/links.csv) · [Mốc thời gian và mã kiểm tra](../../../output/topic-filtering/split-v1/manifest.json)

[split.py](split.py) giữ bản V2 khi mã tin hoặc mã sự kiện xuất hiện lại trong V3. Hai lần thu thập cách nhau khoảng 16 giờ. Tổng cộng có 10.397 mục kể cả phần ngoài mẫu V2.

| Nguồn | Xây dựng | Phát triển | Kiểm tra V3 | Nguồn giữ riêng | Tạm loại |
|---|---:|---:|---:|---:|---:|
| News | 1.878 | 469 | 527 | 280 | 15 |
| Kalshi | 4.323 | 199 | 47 | 0 | 5 |
| Polymarket | 1.570 | 394 | 685 | 0 | 5 |

- Chia V2 theo giờ đăng tin và thời điểm mở sớm nhất của các hợp đồng đủ điều kiện trong sự kiện. Chọn mốc gần tỷ lệ 80/20 nhất theo từng nguồn, giữ nguyên các mục đồng thời. Có 4.045 sự kiện Kalshi mở cùng lúc nên tỷ lệ thực tế lệch nhiều.
- Tập kiểm tra gồm tin đăng sau mốc V2 và sự kiện lần đầu quan sát trong V3. Sự kiện có thể đã mở trước đó. Tách riêng nguồn Wired, PBS, Decrypt và ESPN ở cả hai đợt. Tạm loại 8 mục trong cụm cắt qua mốc chia, 4 mục V3 lặp cụm cũ và 13 tin cũ mới thu được.
- So khớp tiêu đề chuẩn hóa, thêm Jaccard từ 0,8 cho tin có ít nhất 5 từ phân biệt và cùng tập số. Gom 7 cặp liên sàn theo tiêu đề, gồm 3 cặp nhiệt độ tháng 12 giả định cùng năm 2026. Còn 11 cặp gắn cờ `candidate` để đối chiếu, chưa gom. Cụm dùng để tránh chia trùng, không xác nhận điều khoản thanh toán tương đương. Phương pháp này có thể bỏ sót diễn đạt khác nhau.
- Phiếu mới gồm 30 mục mỗi nguồn trong từng tập xây dựng, phát triển và kiểm tra, thêm 30 tin từ nguồn giữ riêng. Đã loại cụm thuộc phiếu AI trước và ẩn dự đoán, nguồn, tập chia. **Chưa có nhãn người duyệt**. Chỉ đưa phiếu trống và [hướng dẫn](LABELS.md) cho người duyệt.

### T1 thử trên tập phát triển

[t1.py](t1.py) học từ vựng và IDF từ một tiêu đề mỗi cụm xây dựng. So cosine giữa tiêu đề và 12 mô tả tiếng Anh tự soạn. Chọn tất cả chủ đề đạt 0,10, lấy điểm cao nhất làm nhãn chính. Ngưỡng chung này chỉ dùng thử. Không dùng nhãn RSS, tag sàn hoặc nhãn AI để huấn luyện. Chưa dùng tên hợp đồng hoặc dự đoán chủ đề con.

| Nguồn | Chấm được / mẫu AI ở tập phát triển | Micro-F1 T0 | Micro-F1 T1 | T1 bỏ trống trên toàn mẫu |
|---|---:|---:|---:|---:|
| News | 16/16 | 0,706 | 0,300 | 13/16 |
| Kalshi | 6/10 | 0,923 | 0,667 | 7/10 |
| Polymarket | 11/11 | 0,923 | 0,526 | 5/11 |

[Bảng T0](../../../output/topic-filtering/split-v1/t1/t0/scores.csv) và [bảng T1](../../../output/topic-filtering/split-v1/t1/t1/scores.csv) dùng cùng 37 mẫu AI, gộp các cách lấy mẫu và bỏ 4 trường hợp thiếu thông tin khi chấm. Không so trực tiếp với nhóm random ở mục 6. T1 bỏ trống 25/37 mục. Chưa đủ căn cứ thay T0. Chưa chấm tập kiểm tra.

### Tái lập

Dùng môi trường Python đã có scikit-learn trong dự án ghép tin. Cần hai bản chụp V2, V3 và hàng đợi T0 tại `t0-v1/queue.jsonl`. Chạy từ thư mục này với đích mới.

```sh
PY=../news-market-matching/.venv/bin/python
OUT=../../../output/topic-filtering/split-replay
"$PY" split.py --out "$OUT"
"$PY" t1.py --root "$OUT" --out "$OUT/t1"
"$PY" -m unittest test_t0 test_split
```

Kiểm thử tích hợp đọc bản cố định `split-v1` khi có dữ liệu cục bộ. Sau khi có phiếu độc lập đầy đủ và đã cố định cấu hình, chấm từng mô hình trên cùng phiếu bằng hai lệnh dưới đây. Giữ riêng điểm kiểm tra và nguồn mới khi lựa chọn ngưỡng.

```sh
"$PY" score.py human.csv --root "$OUT" --predictions "$OUT/items.jsonl" --out "$OUT/human-t0"
"$PY" score.py human.csv --root "$OUT" --predictions "$OUT/t1/predictions.jsonl" --out "$OUT/human-t1"
```

## 8. T2 thử nghiệm vector trung tâm

[Bảng điểm theo nguồn](../../../output/topic-filtering/split-v1/t2/pilot-v1/comparison.csv) · [Nhãn thừa và thiếu](../../../output/topic-filtering/split-v1/t2/pilot-v1/diagnostics.csv) · [Ngưỡng Granite](../../../output/topic-filtering/split-v1/t2/pilot-v1/G-centered-shared/thresholds.json) · [Lỗi Granite](../../../output/topic-filtering/split-v1/t2/pilot-v1/G-centered-shared/evaluation/errors.jsonl)

**Giữ T0.** Trong 33 mục có thể chấm ở tập phát triển, T0 khớp toàn bộ nhãn của 23 mục. Cấu hình T2 có Micro-F1 cao nhất khớp 9 mục. Chênh lệch Micro-F1 giữa cấu hình này và T1 chỉ khoảng 0,005. Mẫu nhỏ, nhiều chủ đề hiếm và nhãn do AI gán nên chưa thể kết luận về khả năng khái quát.

| Phương pháp | Trung tâm | Trừ trung bình | Micro-F1 | Macro-F1 | Khớp toàn bộ |
|---|---|---|---:|---:|---:|
| T0 Metadata + Regex | — | — | 0,822 | 0,740 | 69,7% |
| T1 TF-IDF | — | — | 0,458 | 0,350 | 30,3% |
| Granite | Chung | Không | 0,227 | 0,241 | 12,1% |
| Granite | Riêng | Không | 0,327 | 0,286 | 15,2% |
| Granite | Chung | Có | 0,464 | 0,392 | 27,3% |
| Granite | Riêng | Có | 0,453 | 0,416 | 30,3% |
| BGE-M3 | Chung | Không | 0,304 | 0,194 | 15,2% |
| BGE-M3 | Riêng | Không | 0,239 | 0,186 | 12,1% |
| BGE-M3 | Chung | Có | 0,450 | 0,366 | 15,2% |
| BGE-M3 | Riêng | Có | 0,368 | 0,304 | 18,2% |

### Quy trình và giới hạn

- [embed_topics.py](embed_topics.py) kiểm tra SHA-256 của trọng số cục bộ rồi mã hóa 10.383 tiêu đề khác nhau trong 10.397 mục. Dùng Granite English R2 (G, 768 chiều) và BGE-M3 (M, 1.024 chiều), tối đa 128 token. Chỉ dùng tiêu đề. Mỗi mô hình có tệp `model.json` ghi phiên bản, thiết bị và mã kiểm tra dữ liệu.
- [t2.py](t2.py) lấy 198 mẫu xây dựng có nhãn AI xác định. Chuẩn hóa L2 từng vector, lấy trung bình theo từng nhãn rồi chuẩn hóa lại. Mẫu đa nhãn đóng góp vào từng chủ đề. So bộ chung với hai bộ riêng cho News và Market. Nếu một loại thiếu mẫu cho chủ đề nào, dùng trung tâm chung của chủ đề đó. Biến thể bổ sung `centered` trừ trung bình vector của 198 mẫu xây dựng và chuẩn hóa lại trước khi tính trung tâm. Biến thể này được thử sau khi xem lỗi trên tập phát triển.
- Mỗi lần chấm, loại cả cụm của mục đang xét khỏi dữ liệu chọn ngưỡng. Chọn ngưỡng tối đa F1 từng chủ đề, ưu tiên ngưỡng cao hơn khi hòa. Dưới 3 mẫu dương tính thì dùng ngưỡng chung tối đa Micro-F1. Khi dùng đủ 33 mục chỉ có 5 chủ đề đạt mốc 3, riêng Economy không có mẫu dương tính. Ngưỡng có thể thay đổi mạnh khi bỏ một cụm.
- Tính điểm bằng `dev-held-out.jsonl`. Trong 37 mục phát triển, 4 mục thiếu thông tin chỉ được tính vào tỷ lệ chưa xác định. Tệp `predictions.jsonl` dùng ngưỡng từ toàn tập phát triển và không dùng để tự chấm tập này. Tệp `centroids.npz` lưu trung tâm và vector trung bình cần trừ theo thứ tự chủ đề trong `thresholds.json`. Chưa chấm tập kiểm tra hoặc nguồn giữ riêng.
- Với Granite dùng chung, trừ trung bình giảm số nhãn thừa từ 98 xuống 18 nhưng số nhãn đúng được giữ giảm từ 17 xuống 16 trong tổng số 35. Nhãn đứng đầu trước lọc đúng ở 24/33 mục sau khi trừ trung bình. Cần kiểm tra riêng cách chọn ngưỡng trước khi dùng điểm đa nhãn.

### Chạy lại

Từ thư mục này, dùng môi trường của dự án ghép tin, hai mô hình cục bộ và dữ liệu `split-v1` đã chạy T1. Dùng `--device cpu` cho từng lệnh mã hóa nếu máy không hỗ trợ MPS. Có thể bỏ qua hai lệnh này khi đã có vector cùng bản dữ liệu.

```sh
PY=../news-market-matching/.venv/bin/python
OUT=../../../output/topic-filtering/split-v1/t2
"$PY" embed_topics.py G
"$PY" embed_topics.py M
"$PY" t2.py --out "$OUT/replay"
"$PY" -m unittest test_t0 test_split test_t2
```

Chọn đích mới cho mỗi lần chấm. Mặc định dùng `pilot-ai.csv`. Có thể thay bằng `--review human.csv` khi có đủ mẫu xây dựng cho 12 chủ đề và mẫu phát triển. Chương trình bỏ qua nhãn ngoài hai tập này. Bước tiếp theo là bổ sung nhãn độc lập, ưu tiên chủ đề thiếu mẫu, rồi so KNN với hồi quy logistic đa nhãn ở T3.

## 9. T3 ngày 16/12/2026, KNN và hồi quy logistic đa nhãn

[Bảng điểm theo nguồn](../../../output/topic-filtering/split-v1/t3/pilot-v2/comparison.csv) · [Đối chiếu với T0](../../../output/topic-filtering/split-v1/t3/pilot-v2/changes-vs-t0.csv) · [Số nhãn thừa và thiếu](../../../output/topic-filtering/split-v1/t3/pilot-v2/diagnostics.csv) · [Lỗi Granite KNN 5](../../../output/topic-filtering/split-v1/t3/pilot-v2/G-knn-5/evaluation/errors.jsonl)

**Giữ T0.** Granite KNN 5 đạt Micro-F1 cao nhất trong 8 cấu hình T3. Mô hình này sửa 4 trong 10 mục T0 gán sai nhưng làm sai 11 trong 23 mục T0 đã gán đúng, xét toàn bộ tập nhãn. Ví dụ, KNN bỏ nhãn Sports thừa ở trận Counter-Strike và bổ sung Technology cho tin Etherscan. KNN cũng gán thêm Politics cho thị trường giá BNB và bỏ sót Sports trong tin về đội Ferrari F1.

| Vector | Phương pháp | Micro-F1 | Macro-F1 | Khớp toàn bộ trên 33 mục |
|---|---|---:|---:|---:|
| Granite | KNN 5 | 0,622 | 0,561 | 16 |
| Granite | KNN 15 | 0,595 | 0,553 | 16 |
| Granite | Logistic | 0,519 | 0,524 | 10 |
| Granite | Logistic cân bằng | 0,531 | 0,523 | 10 |
| BGE-M3 | KNN 5 | 0,514 | 0,531 | 12 |
| BGE-M3 | KNN 15 | 0,526 | 0,554 | 13 |
| BGE-M3 | Logistic | 0,468 | 0,458 | 8 |
| BGE-M3 | Logistic cân bằng | 0,474 | 0,457 | 8 |

Granite KNN 5 đạt Micro-F1 lần lượt 0,541 trên News (16 mục), 0,769 trên Kalshi (6 mục) và 0,667 trên Polymarket (11 mục). T0 đạt 0,706, 0,923 và 0,923 trên cùng ba nhóm. Tính chung, KNN giữ được 23/35 nhãn đúng, thêm 16 nhãn thừa và bỏ sót 12 nhãn.

### Thiết kế thử nghiệm

- [t3.py](t3.py) dùng vector tiêu đề T2 đã chuẩn hóa, trừ trung bình 198 mẫu xây dựng có nhãn AI xác định rồi chuẩn hóa lại. Dùng chung mẫu News và Market. KNN lấy 5 hoặc 15 láng giềng theo cosine, bỏ chính mẫu đang truy vấn, tính tổng phiếu đa nhãn theo trọng số softmax với nhiệt độ 0,05.
- Hồi quy logistic huấn luyện 12 bộ phân loại nhị phân với phạt L2, alpha 0,1. So trọng số đều với trọng số nghịch đảo tần suất lớp. Các điểm này chưa được hiệu chỉnh thành xác suất tin cậy.
- Dùng chung cách chọn ngưỡng và chấm theo cụm của [T2](t2.py). Không dùng nhãn từ tập kiểm tra hoặc nguồn giữ riêng. Trong 37 mẫu phát triển, 4 mẫu thiếu thông tin chỉ tham gia tính tỷ lệ chưa xác định. Mẫu nhỏ và nhãn AI giới hạn khả năng suy rộng. So sánh nhiều cấu hình trên cùng tập phát triển cũng có thể làm điểm của cấu hình dẫn đầu cao hơn thực tế.
- Mỗi thư mục mô hình có `model.npz` lưu vector trung bình, mã mẫu xây dựng và tham số cần để dự đoán, `thresholds.json` lưu ngưỡng theo chủ đề. Chỉ dùng `dev-held-out.jsonl` để tính điểm phát triển. File `predictions.jsonl` dùng ngưỡng cuối cùng cho toàn bộ 10.397 mục.

### Chạy lại

Dùng môi trường Python của dự án ghép tin, dữ liệu `split-v1`, dự đoán T1 và hai bộ vector T2. Chọn thư mục đích mới.

```sh
PY=../news-market-matching/.venv/bin/python
"$PY" t3.py --out ../../../output/topic-filtering/split-v1/t3/replay
"$PY" -m unittest test_t0 test_split test_t2 test_t3
```

Có thể truyền `--review human.csv` khi có phiếu độc lập. Cần ít nhất 16 mẫu xây dựng, có cả ví dụ dương và âm cho từng nhãn, cùng các cụm phát triển đủ để chọn ngưỡng. T4 sẽ so metadata, văn bản và kết hợp cả hai, đồng thời đo riêng các mục có nhãn nguồn mâu thuẫn với nội dung.

## 10. T4 ngày 16/12/2026, kết hợp nhãn nguồn và tiêu đề

[Điểm phát triển](../../../output/topic-filtering/split-v1/t4/pilot-v3/comparison.csv) · [Điểm kiểm tra chéo](../../../output/topic-filtering/split-v1/t4/pilot-v3/build-cv/comparison.csv) · [Các thay đổi so với T0](../../../output/topic-filtering/split-v1/t4/pilot-v3/build-cv/changes-vs-t0.csv) · [Đối chiếu từng mục](../../../output/topic-filtering/split-v1/t4/pilot-v3/build-cv/audit.csv)

**Đề xuất kiểm chứng tiếp phương án giữ T0 cho News và kết hợp ba tín hiệu cho Market.** Trong kiểm tra chéo, phương án này gán đúng toàn bộ nhãn cho 148/198 mục, so với 133/198 của T0. Trong 33 mục phát triển có thể chấm, con số tương ứng là 25 và 23. Tuy nhiên, Macro-F1 trên tập phát triển giảm từ 0,740 xuống 0,735. Chưa thay đổi Discover hoặc bộ ghép tin với kèo.

| Cấu hình | Micro-F1 phát triển | Macro-F1 phát triển | Micro-F1 kiểm tra chéo | Macro-F1 kiểm tra chéo |
|---|---:|---:|---:|---:|
| Chỉ metadata | 0,789 | 0,706 | 0,731 | 0,665 |
| Chỉ Regex tiêu đề | 0,500 | 0,522 | 0,357 | 0,375 |
| Chỉ Granite KNN 5 | 0,622 | 0,561 | 0,628 | 0,545 |
| T0 | 0,822 | 0,740 | 0,766 | 0,715 |
| Hai trong ba tín hiệu | 0,793 | 0,737 | 0,720 | 0,655 |
| Giữ nhãn chính T0 và bỏ phiếu nhãn phụ | 0,841 | 0,735 | 0,792 | 0,748 |
| Chỉ kết hợp cho Market | 0,841 | 0,735 | 0,801 | 0,758 |

### Cách kết hợp và chấm

[t4.py](t4.py) lấy ba tín hiệu gồm chủ đề RSS hoặc category/tag sàn được ánh xạ bằng luật V2 không đọc tiêu đề, Regex chỉ đọc tiêu đề và KNN 5 trên Granite từ T3. Mỗi tín hiệu có tối đa một phiếu cho mỗi nhãn.

- `majority` nhận nhãn có ít nhất hai phiếu, xếp theo số phiếu và ưu tiên thứ tự T0 khi hòa. `anchored` luôn giữ nhãn chính T0 và xét các nhãn khác theo quy tắc hai phiếu. Khi T0 trống, dùng kết quả bỏ phiếu, sau đó dùng KNN nếu vẫn trống. Điểm của các nhãn kết hợp là tỷ lệ phiếu. Nhãn chính giữ từ T0 có thể có ít phiếu hơn nhãn phụ.
- `market_only` dùng `anchored` cho Market và giữ tập nhãn T0 cho News. Đây là cấu hình thăm dò chọn sau khi xem kết quả từng nguồn. Kết hợp cho cả News đã làm sai thêm 2/62 tin và không sửa được tin nào trong kiểm tra chéo.
- Tập phát triển dùng dự đoán T3 đã loại cụm đang chấm khi chọn ngưỡng. Có 37 mục, 4 mục thiếu thông tin chỉ tham gia tính tỷ lệ chưa xác định. Kiểm tra chéo riêng trên 198 mục xây dựng có nhãn AI chia theo cụm thành 5 phần. Mỗi lượt chỉ dùng 4 phần còn lại, chia tiếp thành 4 phần để lấy điểm chọn ngưỡng. Vector trung bình và láng giềng đều tính lại trong từng lượt. Nếu ngưỡng KNN bằng 0 thì dùng ngưỡng chung dương hoặc số dương nhỏ nhất để tránh nhận nhãn không có phiếu. [Bảng chia và ngưỡng](../../../output/topic-filtering/split-v1/t4/pilot-v3/build-cv/folds.csv) lưu thông tin từng lượt.
- Chỉ dùng `dev-held-out.jsonl` để chấm phát triển. `predictions.jsonl` dùng ngưỡng cuối trên đủ 10.397 mục. Chưa chấm tập kiểm tra theo thời gian hoặc nguồn giữ riêng. Kiểm tra chéo theo cụm chưa đo khả năng xử lý dữ liệu tương lai.

### Sai khác theo nguồn và nhãn mâu thuẫn

| Nguồn trong kiểm tra chéo | Số mục | Micro-F1 T0 | Micro-F1 chỉ kết hợp cho Market | Sửa đúng | Làm sai thêm |
|---|---:|---:|---:|---:|---:|
| News | 62 | 0,654 | 0,654 | 0 | 0 |
| Kalshi | 88 | 0,864 | 0,879 | 6 | 1 |
| Polymarket | 48 | 0,768 | 0,881 | 10 | 0 |

Nhóm `conflict` có nhãn nguồn nhưng không nhãn nào nằm trong tập nhãn duyệt. Nhóm `extra` có cả nhãn đúng và thừa, `missing` thiếu nhãn nguồn, `consistent` không có nhãn nguồn sai nhưng có thể thiếu nhãn phụ. Chỉ dùng các nhóm này để phân tích lỗi.

Trong 29 mục mâu thuẫn của kiểm tra chéo, `market_only` chỉ khớp toàn bộ 2 mục, Micro-F1 đạt 0,164 so với 0,158 của T0. Trên tập phát triển, phương án này khớp 1/6 mục mâu thuẫn. Giữ nhãn chính hạn chế khả năng sửa nhãn nguồn sai. Cần duyệt độc lập trước khi chọn phương án triển khai, đặc biệt với những tin RSS ngoài chuyên mục.

### Chạy lại

Dùng dữ liệu `split-v1`, vector Granite của T2 và kết quả `G-knn-5` của T3. Chọn thư mục đích mới. Khi dùng phiếu người duyệt, chạy lại T3 và T4 với cùng `--review human.csv` và trỏ `--t3` đến thư mục T3 vừa tạo.

```sh
PY=../news-market-matching/.venv/bin/python
"$PY" t4.py --out ../../../output/topic-filtering/split-v1/t4/replay
"$PY" -m unittest test_t0 test_split test_t2 test_t3 test_t4
```

<a id="impact"></a>

## 11. Tác động lên lọc chủ đề và ghép tin ngày 16/12/2026

### Bộ lọc

[Điểm tổng hợp](../../../output/topic-filtering/split-v1/impact-v1/filter-summary.csv) · [Precision và recall từng chủ đề](../../../output/topic-filtering/split-v1/impact-v1/filter-topics.csv) · [Số mục và độ trễ](../../../output/topic-filtering/split-v1/impact-v1/latency.json)

[Phép đo ngoại tuyến](impact.py) coi mỗi lần một mục xuất hiện dưới một bộ lọc là một kết quả. Precision là tỷ lệ kết quả đúng trong danh sách trả về. Recall là tỷ lệ kết quả đúng được tìm thấy trong toàn bộ nhãn duyệt. Cộng số đếm trên cả 12 bộ lọc, loại mục chưa đủ thông tin. Mẫu có nhãn AI và thiên về các ca khó, chưa đại diện lưu lượng Discover.

| Mẫu | Số mục | Precision T0 | Precision T4 | Recall T0 | Recall T4 |
|---|---:|---:|---:|---:|---:|
| Market, kiểm tra chéo | 136 | 79,5% | 87,7% | 85,5% | 88,3% |
| Market, phát triển | 17 | 85,7% | 100% | 100% | 94,4% |
| News, kiểm tra chéo | 62 | 71,8% | 71,8% | 60,0% | 60,0% |
| News, phát triển | 16 | 70,6% | 70,6% | 70,6% | 70,6% |

Trên Market kiểm tra chéo, số kết quả sai giảm từ 32 xuống 18 và số nhãn đúng bị bỏ sót giảm từ 21 xuống 17. Riêng Economy, precision giảm từ 9/12 xuống 9/15. Với Technology, T4 chỉ tìm được 2/4 mục đúng. Trên 17 sự kiện phát triển, T4 bỏ sót một nhãn đúng mà T0 giữ được.

[Đo bằng Node.js](filter-bench.mjs) với nhãn đã lưu, khớp nhãn chính hoặc phụ, duyệt đủ 12 chủ đề trong 10 vòng làm nóng và 100 vòng đo. Cả T0 và T4 đều không có danh sách rỗng (0/12) trên từng danh mục đầy đủ. Với T4, p95 khoảng 0,12 ms trên 7.228 sự kiện và 0,05 ms trên 3.169 tin. Chỉ đo thao tác lọc mảng trong bộ nhớ. Chưa đo tải dữ liệu, suy luận, sắp xếp, hiển thị trên thiết bị người dùng hoặc kết hợp nhiều điều kiện. Không dùng chênh lệch thời gian nhỏ giữa hai lượt chạy để chọn mô hình.

### Ghép tin với kèo

[Điểm xếp hạng](../../../output/topic-filtering/split-v1/impact-v1/ranking.csv) · [So sánh theo cặp](../../../output/topic-filtering/split-v1/impact-v1/paired.csv) · [Loại cụm trùng](../../../output/topic-filtering/split-v1/impact-v1/no-overlap.csv) · [Chi tiết từng tin](../../../output/topic-filtering/split-v1/impact-v1/per-query.jsonl)

Giữ nguyên 30 hợp đồng của từng bộ truy xuất trên 86 tin V2 có nhãn liên quan, gồm 49 tin có ít nhất một kèo trực tiếp đã biết. Kiểm tra mã dữ liệu, danh sách và thứ hạng gốc trước khi chạy. Điểm dưới đây dùng nhãn cặp tin và hợp đồng V2. Tất cả top 3 đều đủ nhãn. Các tin được chọn ưu tiên, chưa đại diện mẫu ngẫu nhiên.

| Bộ truy xuất | Tắt chủ đề | Luật V2 | Đa nhãn T0 | Đa nhãn T4 | Hit@3 cả bốn cách |
|---|---:|---:|---:|---:|---:|
| BM25 + Granite | 0,8082 | 0,8105 | 0,8132 | 0,8114 | 44/49 |
| Weighted BM25 + Granite | 0,8209 | 0,8178 | 0,8205 | 0,8187 | 44/49 |

Bốn cột điểm là nDCG@3. Luật đa nhãn giữ công thức V2 ở mục 2, lấy bonus lớn nhất trên các nhãn chung. Mỗi nhãn chính có trọng số 1 và nhãn phụ 0,5. Nhân hai trọng số để được 1, 0,5 hoặc 0,25. Không trùng nhãn thì bonus bằng 0. Nếu thiếu chủ đề của tin, giữ nguyên danh sách. Hợp đồng thiếu chủ đề giữ nguyên vị trí. Mọi cấu hình giữ được kèo trực tiếp đã biết trong top 30 cho 47/49 tin.

Với Weighted BM25 + Granite, đa nhãn T4 so với tắt chủ đề tăng điểm ở 2 tin, giảm ở 7 và giữ nguyên ở 77. Chênh lệch trung bình là −0,0022 với khoảng bootstrap 95% từ −0,0181 đến +0,0164 (20.000 lượt lấy mẫu lại theo tin). Khi giữ công thức đa nhãn và chỉ đổi T0 sang T4, 85 tin giữ nguyên điểm và 1 tin giảm ở mỗi bộ truy xuất.

Loại tin có cụm tin hoặc bất kỳ sự kiện nào trong top 30 trùng cụm thuộc phiếu xây dựng hay phát triển đã dùng ở T4. Mỗi bộ truy xuất còn 42 tin, trong đó 20 tin trực tiếp. Cả bốn cách đều đạt Hit@3 là 17/20. Đa nhãn T0 và T4 có cùng nDCG@3 trên từng bộ truy xuất. Đây là kiểm tra độ nhạy với trùng dữ liệu. Các tin vẫn cùng đợt thu thập và chưa thay thế tập kiểm tra độc lập.

### Tái lập và quyết định

Chạy từ thư mục này với kết quả T4, dữ liệu cục bộ V2 gồm stage4 và weights, môi trường Python của dự án ghép tin và Node.js. Chọn đích mới mỗi lần.

```sh
PY=../news-market-matching/.venv/bin/python
"$PY" impact.py --out ../../../output/topic-filtering/split-v1/impact-replay
"$PY" -m unittest test_t0 test_split test_t2 test_t3 test_t4 test_impact
node --test filter-bench.test.mjs
```

Giữ nguyên thứ hạng hiện hành. Trước khi triển khai bộ lọc Market, cần chấm [phiếu 300 mục](../../../output/topic-filtering/split-v1/review.csv) theo [hướng dẫn](LABELS.md), giữ cố định cấu hình khi mở tập kiểm tra và báo cáo riêng nguồn mới. Kết quả đo trên giao diện ở mục 12.

<a id="website-pilot"></a>

## 12. Tích hợp thử trên Discover và kiểm tra trình duyệt ngày 16/12/2026

**Phạm vi** là nút Markets trên Discover và hộp Kalshi dùng chung ở trang chi tiết sự kiện. Không đổi nguồn tin biên tập, bài viết cá nhân, Related markets, giá, giao dịch hoặc thứ hạng ghép tin. Chưa triển khai lên máy chủ công khai. Polymarket vẫn chỉ được đánh giá ngoại tuyến.

### Đường đi của dữ liệu

1. [export_topics.py](export_topics.py) kiểm tra bản dữ liệu và xuất 4.574 sự kiện Kalshi từ dự đoán T4 đã lưu vào `bunny-wallet-website/output/market-topics.json` trên máy. Không đóng gói trọng số mô hình vào trình duyệt. Tệp này nằm ngoài Git.
2. [API Markets](../../app/api/markets/route.ts) lấy hợp đồng đang hoạt động và giá từ Kalshi. [Bộ phân loại](../../lib/market-topics.ts) chỉ dùng T4 khi mã sự kiện, tiêu đề và danh mục trùng bản xuất và nhãn hợp lệ. Các hợp đồng con dùng chung nhãn. Sự kiện mới, tiêu đề thay đổi, thiếu tệp hoặc không có nhãn T4 sẽ dùng T0. T0 không xác định được thì hiện danh mục gốc của sàn. Không tự tính embedding cho sự kiện mới.
3. [Bộ lọc](../../lib/market-browser.ts) và [hộp Markets](../../components/dialogs.tsx) hiển thị cả nhãn chính và phụ, cho phép tìm theo nhãn hoặc danh mục gốc. Chọn một chủ đề để xem mọi hợp đồng mang nhãn đó. Clear filters khôi phục danh sách. Khi làm mới, giữ lựa chọn nếu chủ đề còn trong dữ liệu.
4. Khi đổi luật Python, dùng tùy chọn `--patterns` để xuất lại [Regex](../../lib/topic-patterns.json), sau đó đối chiếu lại quy tắc hiệu chỉnh và thứ tự nhãn. Trong lần kiểm tra này, T0 TypeScript khớp nhãn chính và phụ với Python trên 4.574/4.574 sự kiện Kalshi.

### Bật thử và quay lại

Chạy từ thư mục `bunny-wallet-website` có sẵn dữ liệu `../output/topic-filtering/split-v1` và kết quả `t4/pilot-v3`. Lệnh xuất chỉ cập nhật tệp tra cứu cục bộ từ dự đoán đã có. Muốn tăng độ phủ phải tạo dự đoán cho sự kiện mới trước khi xuất lại.

```sh
research/news-market-matching/.venv/bin/python research/topic-filtering/export_topics.py
MARKET_TOPIC_MODE=t4 npm run dev -- --hostname 127.0.0.1 --port 3196
```

Mở [Discover cục bộ](http://127.0.0.1:3196/), chọn **Markets → Topic**. Để đối chiếu, khởi động lại với `MARKET_TOPIC_MODE=t0`. Bỏ biến môi trường và khởi động lại để trở về danh mục Kalshi ban đầu. Có thể kiểm tra trường `topicModel` trong `/api/markets` để phân biệt T4, T0 và trường hợp chỉ có category.

### Đo trên trình duyệt

[Script kiểm tra](browser-check.cjs) · [Kết quả bản build cục bộ](../../../output/topic-filtering/browser-production.json) · [Kiểm thử API và bộ lọc](../../tests/market-topics.test.ts)

Chrome 159 chạy headless trên máy phát triển, dùng bản `next build` và dữ liệu Kalshi trực tiếp. Hai lượt cùng có 982 hợp đồng thuộc 10 chủ đề. Trong đó 664 hợp đồng dùng T4 (67,6%), 318 dùng T0 và không có lỗi tải một phần. Đây là tỷ lệ sử dụng nhãn theo hợp đồng, không phải độ chính xác.

| Khung nhìn | Mở Markets đến khi thấy dòng đầu | p95 đổi chủ đề | Số lần đo |
|---|---:|---:|---:|
| 1.440 × 844 | 1.616 ms | 33,8 ms | 50 |
| 390 × 844 | 122 ms | 34,1 ms | 50 |

Thời gian mở đo một lần mỗi khung nhìn theo thứ tự trong bảng, có thể bị ảnh hưởng bởi mạng và bộ nhớ đệm. Không so tốc độ thiết bị từ hai con số này. Độ trễ lọc đo từ sự kiện change đến callback requestAnimationFrame thứ hai sau 5 lượt làm nóng. Đây là phép đo gần đúng trên Chrome máy tính, chưa đo điện thoại thật hay INP của người dùng. Script kiểm tra danh sách lựa chọn, số kết quả từng chủ đề, tìm theo ticker, khớp nhãn phụ, xóa bộ lọc, lỗi trang và tràn ngang. Dữ liệu trực tiếp thay đổi theo thời gian.

Tái lập từ thư mục website với Chrome và Playwright có sẵn. Đặt NODE_PATH trỏ đến thư mục node_modules chứa Playwright nếu cài ngoài dự án. Chạy lệnh kiểm tra trình duyệt ở cửa sổ khác khi máy chủ đang chạy.

```sh
npm run check
npm test
npm run build
MARKET_TOPIC_MODE=t4 npm run start -- --hostname 127.0.0.1 --port 3197
node research/topic-filtering/browser-check.cjs http://127.0.0.1:3197
```

Kết quả kiểm tra ngày 16/12 gồm 39 bài kiểm thử website, 29 bài Python về chủ đề, 9 bài V2 và 1 bài Node về lọc đều đạt. TypeScript và build thành công.

### Duyệt độc lập còn mở

[Phiếu 300 mục](../../../output/topic-filtering/split-v1/review.csv) còn 300 ô trống. Chỉ gửi bản sao phiếu và [hướng dẫn](LABELS.md) cho người duyệt. Giữ nguyên mã, lưu bản đã duyệt dưới tên `human.csv`. Không dùng nhãn AI hoặc dự đoán để điền phiếu. Chưa thể kết luận chất lượng độc lập từ phép đo giao diện.

[verify_review.py](verify_review.py) chấm hai bộ dự đoán cố định, không huấn luyện lại. Chương trình kiểm tra mã phiếu, nhãn và SHA-256 dự đoán T0/T4 trong `impact-v1/manifest.json`. Đã thử việc từ chối phiếu trống và luồng xuất báo cáo với dữ liệu giả tạm thời. Chưa có bảng điểm của người duyệt.

```sh
cd research/topic-filtering
../news-market-matching/.venv/bin/python verify_review.py human.csv --out ../../../output/topic-filtering/independent-v1
```

Đọc `comparison.csv` theo nguồn và tập, ưu tiên `test` và `unseen_source`. Đối chiếu `topics.csv` và `errors.jsonl` trong hai thư mục t0 và t4, đặc biệt Economy, Technology và các trường hợp RSS sai chuyên mục. Giữ nguyên cấu hình khi đọc điểm kiểm tra. Không tự động bật T4 công khai sau khi chấm.
