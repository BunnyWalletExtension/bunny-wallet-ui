# Tối ưu ghép tin với sự kiện và hợp đồng dự đoán

**Kế hoạch sau V3 · 15/12/2026** · [Lộ trình chung](../../BUNNYWALLET_NEWS_MODEL_ROADMAP.md) · [Kết quả đã đo](results/README.md) · [Phân loại và lọc chủ đề](../topic-filtering/README.md)

**Mục tiêu** là đưa đúng hợp đồng vào ba vị trí đầu. Khi tin chỉ đủ căn cứ xác định sự kiện, Discover có thể hiện nhóm kèo. Khi chưa có kết quả phù hợp, hệ thống có thể trả rỗng.

Đầu vào gồm tin tiếng Anh, thời điểm tra cứu và danh mục hợp đồng còn mở tại thời điểm đó. Đầu ra gồm sự kiện, mã hợp đồng, thứ hạng và mức hiển thị. Điểm liên quan không biểu thị xác suất YES. Việc phân loại từng tin hoặc từng thị trường được nghiên cứu riêng. Mọi thử nghiệm dưới đây có thể chạy khi tắt tín hiệu chủ đề.

## 1. Mốc so sánh

| Phép đo | Kết quả quan sát được | Ý nghĩa cho vòng tiếp theo |
|---|---|---|
| V2 trên 86 tin đủ nhãn | BM25 + Granite đạt 0,8082 nDCG@3. Weighted BM25 + Granite đạt 0,8209. Cả hai trúng 44/49 tin trực tiếp | Giữ cả hai làm mốc để tách tác động của trọng số tên |
| V2 trên 85 tin chung của 32 cấu hình | Weighted BM25 + Granite đạt 0,8206. Hai hợp đồng mới ở tin 92 chưa có nhãn | Chấm bổ sung hoặc cố định tập chung trước khi so sánh |
| V2 trên 49 tin trực tiếp | BM25 + RoBERTa + chủ đề trúng 46/49 ở top 3 và 49/49 ở top 30 theo nhãn hiện có | Thử xếp hạng lại 30 ứng viên. Kiểm tra riêng tác động của RoBERTa và chủ đề |
| V3 ngẫu nhiên, 26 tin đủ nhãn | Granite ghép BM25 gốc đạt 0,7962, bản tăng trọng số đạt 0,8045. Khoảng 95% của chênh lệch chứa 0 | Chưa đủ bằng chứng đổi mặc định |
| V3 sau lọc | Hit@3 trực tiếp giảm từ 10/12 xuống 0/12 ở nhóm ngẫu nhiên và từ 5/6 xuống 0/6 ở nhóm bất đồng | Chấm cả trước và sau khi lọc hiển thị |

Nguồn cục bộ gồm [bảng 32 cấu hình](../../../output/news-market-matching/benchmark-v2/weights/REPORT.md), [thứ hạng V2](../../../output/news-market-matching/benchmark-v2/weights/rankings.jsonl) và [đánh giá V3](../../../output/news-market-matching/benchmark-v3/reviewed/95614915026560d6/ASSESSMENT.md). Xem thêm [quy tắc hiển thị hiện tại](ABSTENTION.md).

## 2. Chuẩn bị trước khi tối ưu

- [ ] **Rà nhãn có ảnh hưởng lớn.** Đối chiếu tin V2 số 39, 44, 70, 85 và 118 với nội dung gốc, thời điểm và điều khoản. Tin 118 nói về mùa bão Đại Tây Dương nhưng sáu kèo tàu qua eo biển Malacca có nhãn trực tiếp. Giữ bản nộp ban đầu, lưu phần duyệt lại thành phiên bản mới kèm ID tin và mã hợp đồng.
- [ ] **Bổ sung nhãn thiếu.** Bắt đầu từ [hai cặp của tin 92](../../../output/news-market-matching/benchmark-v2/weights/missing.jsonl). Khi có model mới, gộp ứng viên mới vào danh sách duyệt ẩn tên model. Tách rõ cặp chưa chấm, cặp không khớp và tin đã xác minh không có kèo trong danh mục.
- [ ] **Đồng nhất đầu vào.** Đối chiếu [văn bản benchmark](retrieve.py) với [dữ liệu Discover gửi đi](../../lib/discover-shadow.ts). Chạy trên cùng danh mục trước khi so sánh tiêu đề đơn, tiêu đề kèm tên sự kiện và bản có điều kiện phân xử. Với tin, thử bổ sung tóm tắt RSS có sẵn tại thời điểm tra cứu. Ghi riêng kết quả trên danh mục 20.000 hợp đồng và danh mục ứng dụng giới hạn 2.500.

## 3. Các thử nghiệm theo thứ tự ưu tiên

| Bước | Thay đổi cần thử | Cách kiểm tra |
|---|---|---|
| 1. Tạo ứng viên | Lấy top 30 của Weighted BM25 + Granite và BM25 + RoBERTa riêng rẽ, rồi thử hợp hai danh sách và loại mã trùng | Đo Hit@10, Hit@30, số ứng viên mới có nhãn trực tiếp và thời gian mã hóa |
| 2. Xếp hạng lại | Dùng cross-encoder có sẵn để đọc từng cặp tin và kèo trong top 10, 20 hoặc 30. Thử MiniLM trước, sau đó BGE reranker nếu cần | Giữ nguyên danh sách ứng viên của từng phép so sánh. Đo nDCG@3, Hit@1, Hit@3, MRR@10 và p95 |
| 3. Tìm sự kiện trước | Tạo chỉ mục theo sàn và mã sự kiện. Tìm 10 sự kiện, xếp lại và xét hợp đồng con của 3 sự kiện đầu | So với tìm thẳng hợp đồng. Đo Event Hit@3, Hit@3 trực tiếp và số sự kiện liên quan khác nhau |
| 4. So điều kiện | Tách chủ thể, hành động, đối tượng, kỳ, đơn vị và ngưỡng. Phân biệt thiếu dữ kiện với mâu thuẫn rõ ràng | Dùng các ca cùng người khác hành động, đảo chủ thể, cùng chỉ số khác kỳ. Bỏ lần lượt từng tín hiệu để đo đóng góp |
| 5. Học cách xếp hạng | Khi có đủ cụm sự kiện độc lập, thử hồi quy logistic có điều chuẩn trên điểm BM25, vector, thứ hạng và tín hiệu điều kiện. Sau đó cân nhắc LambdaMART | Chia tập theo cụm tin và thời gian. 3.016 cặp V2 chỉ đến từ 86 tin có điểm |
| 6. Chọn mức hiển thị | Phân tích từng lý do loại kèo. Thử giữ sự kiện khi còn thiếu kỳ hoặc ngưỡng và kiểm tra điều kiện trước khi hiện hợp đồng | Đo tỷ lệ trúng sau lọc, độ chính xác của hợp đồng hiển thị, độ phủ và tỷ lệ hiện sai trên tin âm đã xác minh |

### Các phương án đã thử thăm dò trên V2

- **WRRF.** Với 85 tin chung, tăng tỷ lệ Weighted BM25 so với Granite từ 50/50 lên 70/30 đưa nDCG@3 từ 0,8206 lên 0,8233 nhưng Hit@3 giảm từ 44 xuống 42 trên 49 tin trực tiếp. Giữ 50/50 làm mốc. Tái chạy các tỷ lệ từ 20/80 đến 80/20 với bước 10 điểm phần trăm nếu đổi dữ liệu.
- **Kết hợp hai bảng xếp hạng.** Trên 86 tin, lấy hợp hai top 3 của Weighted BM25 + Granite và Weighted BM25 + RoBERTa có ưu tiên chủ đề. Tính lại RRF với k = 60 theo vị trí trong hai top 10. nDCG@3 đạt 0,8256 và Hit@3 đạt 45/49, nhưng Hit@1 giảm từ 38 xuống 37. Mức tăng Hit@3 phụ thuộc tin 85.
- **Đa dạng sự kiện.** 30/86 tin của Weighted BM25 + Granite có cả ba vị trí thuộc một sự kiện. Khi ưu tiên một hợp đồng mỗi sự kiện trong top 10 rồi bù chỗ trống, nDCG@3 giảm từ 0,8209 xuống 0,7495. Vì vậy cần thử chỉ mục sự kiện riêng.

Các phép thử thăm dò dùng lại dữ liệu phát triển. Khi tái chạy, lưu cấu hình, danh sách ứng viên, điểm từng tin và mã băm đầu vào để có thể kiểm tra độc lập.

## 4. Điều kiện chọn phiên bản

1. Khóa cấu hình trước khi thu kỳ đánh giá mới. Giữ riêng mẫu ngẫu nhiên và mẫu bất đồng. V2 và V3 đã được dùng để phân tích lỗi.
2. So sánh trên cùng tập đủ nhãn, báo mẫu số từng chỉ số và khoảng tin cậy ghép cặp theo cụm sự kiện. Kiểm tra độ nhạy với những nhãn vừa rà lại.
3. Đo p50, p95 và bộ nhớ trên cùng phần cứng, kích thước danh mục và mức tải. Ghi riêng chi phí chạy thêm encoder.
4. Chỉ đề xuất đổi Discover khi cải thiện được xác nhận trên kỳ mới, không làm giảm khả năng tìm kèo trực tiếp sau lọc và kiểm soát được tỷ lệ hiện sai. Nếu còn thiếu tin âm đã xác minh, tiếp tục [chạy song song](STAGE5.md).
