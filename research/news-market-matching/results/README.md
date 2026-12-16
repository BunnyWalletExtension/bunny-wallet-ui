# Ghép tin tiếng Anh với kèo dự đoán

**Cập nhật ngày 15/12/2026.** [So sánh 14 cấu hình](ablation.csv) · [Điểm theo 12 chủ đề](by-topic.csv) · [Cách chạy giai đoạn 4](../STAGE4.md) · [Kiểm định V3 và Discover](../STAGE5.md)

## V2 · Tập phát triển

Từ 1.200 tiêu đề và 20.000 hợp đồng Kalshi và Polymarket, người duyệt đã chấm 120 tin ưu tiên. Trong 86 tin đủ dữ liệu, 49 tin có kèo khớp trực tiếp và 37 tin chỉ có kèo liên quan gián tiếp. Loại 34 tin thiếu dữ liệu khỏi phép so sánh. Có 3.016 cặp đã chấm.

| Phương pháp | nDCG@3 trên 86 tin | Hit@3 trên 49 tin trực tiếp | Tăng / giữ / giảm so với BG |
|---|---:|---:|---:|
| BM25 + Granite (BG) | 0,8082 | 44/49 | 0 / 86 / 0 |
| Tăng trọng số tên riêng trong BM25 rồi ghép Granite (weighted_only) | 0,8209 | 44/49 | 7 / 79 / 0 |
| Cộng thêm điểm tên sau khi ghép (weighted) | 0,8195 | 43/49 | 8 / 75 / 3 |
| Tất cả tín hiệu (full) | 0,8089 | 43/49 | 10 / 69 / 7 |

nDCG@3 ưu tiên kèo có điểm cao ở đầu danh sách. Hit@3 đếm tin có ít nhất một kèo khớp trực tiếp trong ba vị trí đầu. Tất cả cấu hình đều đủ nhãn ở top 3. nDCG@10 chỉ tính trên 75 tin đủ nhãn chung.

Bản weighted_only tăng 0,0127 nDCG@3 so với BG. Khoảng bootstrap 95% theo tin là [+0,0041, +0,0231] với 20.000 lần lấy mẫu ghép cặp. Đây là kết quả thăm dò do cấu hình được thêm sau khi xem các đối chứng và ba tin tăng điểm cùng nói về một giải đấu. Khi bỏ toàn bộ Esports, mức tăng còn 0,0085 trên 77 tin.

## V3 · Kiểm định ở kỳ tiếp theo

Đã khóa BG và weighted_only trước khi lấy dữ liệu. Bộ duyệt V3 có 57 tin lấy ngẫu nhiên và 29 tin mà hai phương pháp có top 3 khác nhau, tổng cộng 939 cặp trên 12 chủ đề. Danh mục lúc đọc lại gồm 10.060 hợp đồng Kalshi và 9.940 hợp đồng Polymarket.

Đã xác nhận 86/86 tin. Có 18 tin trực tiếp, 23 tin chỉ gián tiếp và 45 tin thiếu dữ liệu. Không có tin nào được xác nhận không khớp toàn danh mục. Điểm xếp hạng dựa trên 41 tin có nhãn dương. Giữ nguyên nhãn đã nộp.

| Nhóm | Đã duyệt | Đủ nhãn | BG | Weighted BM25 + Granite | Chênh lệch nDCG@3, khoảng 95% | Hit@3 từ BG sang bản tăng trọng số |
|---|---:|---:|---:|---:|---:|---:|
| Ngẫu nhiên | 57 | 26 | 0,7962 | 0,8045 | +0,0084 [0,0000 đến 0,0228] | 9/12 → 10/12 |
| Bất đồng | 29 | 15 | 0,7254 | 0,7826 | +0,0572 [−0,0474 đến 0,1780] | 5/6 → 5/6 |

Cả hai khoảng bootstrap ghép cặp 95% đều chứa 0. Kết quả nghiêng về bản tăng trọng số tên riêng nhưng chưa đủ để thay cách xếp hạng trên Discover. Nhóm bất đồng được chọn vì hai phương pháp trả top 3 khác nhau nên cần báo riêng. Không dùng nhóm này để ước lượng mức cải thiện trên toàn bộ tin.

Nhóm ngẫu nhiên có 2 tin tăng điểm, 24 hòa và 0 giảm. Nhóm bất đồng có 3 tăng, 10 hòa và 2 giảm. Thử loại lần lượt từng tin cho thấy mức tăng Hit@3 ở nhóm ngẫu nhiên phụ thuộc vào một tin duy nhất. Cần đối chiếu lại nhãn trực tiếp cho các trường hợp khác điều kiện sự kiện. Chưa thể đánh giá ngưỡng trả rỗng vì còn thiếu mẫu âm đã xác minh.

Khi kiểm tra lại 24 câu dựng sẵn từ V2, có 21 câu còn sự kiện đích trong danh mục V3. Cả hai cấu hình tìm đúng sự kiện ở top 3 cho 19/21 câu. Kết quả này chỉ dùng để phát hiện lỗi hồi quy.

## Bộ lọc hiển thị thử nghiệm

[Xem báo cáo và cách chạy](../ABSTENTION.md). Sau lọc, 9/41 tin V3 có điểm chỉ hiện sự kiện và 32 tin trả rỗng. Không trường hợp nào hiện ticker, kể cả 18 tin có nhãn trực tiếp. Giữ luồng mặc định trong khi kiểm tra độ phủ và các trường hợp thiếu nhãn âm.

## Chạy thử Discover

Dịch vụ Python chạy cục bộ sau khi API trả phản hồi. Mặc định tắt. Với 500 tiêu đề Kalshi cố định và 50 lượt HTTP tuần tự sau khi làm nóng bộ nhớ đệm, p50 là 88,55 ms và p95 là 366,80 ms. Phép đo loại trừ thời gian khởi động mô hình và tải danh mục từ sàn.

Khi thiếu hợp đồng đúng kỳ hoặc đúng ngưỡng, kèo khác chủ đề vẫn có thể lọt vào top 3. Cần kiểm định quy tắc trả rỗng trước khi dùng kết quả này trên giao diện.

Repo lưu mã nguồn và số liệu tổng hợp. Bản thu RSS, nội dung gán nhãn, vector, checkpoint và các trang duyệt chứa dữ liệu nằm trong thư mục cục bộ ngoài Git.
