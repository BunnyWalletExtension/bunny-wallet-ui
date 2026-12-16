# Hướng dẫn duyệt chủ đề

Đọc tiêu đề và các ví dụ hợp đồng trong cùng hàng. Chọn những chủ đề mà người lọc sẽ muốn thấy mục này. Chỉ tính nội dung được đề cập trực tiếp. Tên công ty, nhân vật, quốc gia hay nền tảng xuất hiện thoáng qua chưa đủ để thêm nhãn.

| Nhãn | Phạm vi | Ví dụ đúng | Ca dễ nhầm |
|---|---|---|---|
| Politics | Bầu cử, chức vụ, chính sách trong nước | Ai thắng ghế thượng viện? | Bổ nhiệm lãnh đạo NATO thuộc Geopolitics |
| Geopolitics | Quan hệ quốc tế, xung đột, tổ chức liên quốc gia | EU kết nạp thành viên | Bầu thủ tướng nước khác vẫn là Politics |
| Economy | Tăng trưởng, lao động, thương mại, chính sách tiền tệ | Fed điều chỉnh lãi suất | Lợi suất trái phiếu trên thị trường thuộc Finance |
| Finance | Giá tài sản, ngân hàng, vốn và kết quả kinh doanh | Vốn hóa Alphabet | Chỉ nhắc công ty công nghệ chưa đủ thêm Technology |
| Crypto | Token, blockchain, giao thức và giá tài sản số | Giá BTC | So BTC với vàng thì thêm Finance |
| Sports | Thi đấu thể thao, cờ, đội và vận động viên | Chung kết NBA | Thi đấu bóng đá trên máy tính thuộc Esports |
| Esports | Giải đấu trò chơi điện tử, đội và tuyển thủ | Đội thắng giải Valorant | Ra mắt trò chơi thông thường thuộc Entertainment |
| Technology | Sản phẩm, hạ tầng, phần mềm, AI | Phát hành mô hình AI | Giá cổ phiếu hãng chip thuộc Finance |
| Entertainment | Phim, nhạc, trò chơi, chương trình, giải thưởng | Đề cử Oscar | Đời tư diễn viên thuộc Culture |
| Weather | Thời tiết, thiên tai khí tượng và khí hậu | Mưa lớn, nắng nóng | Động đất thuộc Science |
| Science | Nghiên cứu, toán, y sinh, địa chất, không gian | Thử nghiệm điều trị bệnh | Dự báo mưa thông thường thuộc Weather |
| Culture | Xã hội, nghệ thuật, sách, đời sống, người nổi tiếng và mạng xã hội | Lượng người theo dõi nhà sáng tạo | Sự cố kỹ thuật nền tảng thuộc Technology |

Điền cột `labels` bằng tên nhãn trong bảng, nối bằng `|` nếu có nhiều nhãn. Ví dụ `Economy|Geopolitics|Technology` cho thuế quan giữa hai nước nhắm vào ngành chip. Thứ tự không ảnh hưởng điểm. Ghi `unknown` khi thiếu ngữ cảnh, như hai tên đội không rõ môn. Ghi `none` nếu hiểu rõ nội dung nhưng nằm ngoài 12 chủ đề, như mã giảm giá chung. Ô trống là chưa duyệt.

Mỗi sự kiện chỉ có một hàng. Xét chủ đề chung, tránh suy rộng chi tiết của một hợp đồng sang toàn sự kiện. Giữ nguyên `review_id`, lưu bản sao CSV UTF-8 và không xem dự đoán hay nhãn thử trước khi hoàn tất.
