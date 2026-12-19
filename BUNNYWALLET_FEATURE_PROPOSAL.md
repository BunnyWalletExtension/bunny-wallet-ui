# BunnyWallet | Đề xuất phát triển sản phẩm

**19.12.2026 · Bản thảo để duyệt · Phạm vi 12 tháng**

## Quyết định đề xuất

Dành chu kỳ đầu cho một trải nghiệm trọn vẹn trên Discover. Người đọc chọn một câu hỏi từ tin tức, hiểu chính xác điều kiện YES, ghi nhận định riêng rồi quay lại khi có bằng chứng mới. Họ có thể đi hết hành trình mà chưa cần kết nối ví.

**Ba tính năng nên ra mắt cùng nhau** là thẻ điều kiện hợp đồng, dự đoán trước khi xem giá và hộp thư cập nhật theo nhận định. Song song, sửa cách hiển thị khoảng trống dữ liệu trong mô phỏng để người dùng biết kết quả nào có thể kiểm chứng.

Giả thuyết cần thử là người dùng sẽ quay lại nhiều hơn nếu mỗi lần mở BunnyWallet họ biết điều gì đã thay đổi trong chính câu hỏi họ từng quan tâm. Tạm giữ nguyên cơ chế vay, không mở rộng giao dịch tiền thật trong phạm vi đề xuất.

## 01 · Một lần sử dụng từ đầu đến cuối

Ví dụ giả định về một công ty chuẩn bị ra mắt sản phẩm.

1. **Thứ hai.** Minh đọc tin “Công ty dự kiến công bố thiết bị vào tháng 6”. Discover tìm thấy hai hợp đồng về ngày công bố và ngày giao hàng. BunnyWallet tô đậm cụm từ khác nhau. Minh chọn ngày giao hàng.
2. **Trước khi xem giá.** Minh dự đoán 65%, ghi “Tôi sẽ hạ xuống dưới 40% nếu đến ngày 15 vẫn chưa mở đặt trước”. Sau khi lưu, Minh có thể xem giá tham chiếu kèm thời điểm và độ chênh giá mua bán.
3. **Thứ tư.** Bảy bài báo cùng dẫn một thông cáo. Hộp thư chỉ hiện một cập nhật. Công ty đã công bố sản phẩm nhưng chưa xác nhận ngày giao. Minh giữ nguyên dự đoán và ghi lý do.
4. **Ngày 15.** BunnyWallet nhắc Minh kiểm tra điều kiện đã đặt. Minh sửa dự đoán xuống 35%. Hệ thống giữ cả hai phiên bản.
5. **Khi có kết quả.** Hợp đồng công bố là YES, giao hàng là NO. Minh xem nguồn kết luận, diễn biến nhận định và tác động của lần chỉnh sửa. Nếu chưa có kết quả chính thức, màn hình tiếp tục ghi “Đang chờ”.

Một câu hỏi đã lưu là điểm nối giữa Discover, trang sự kiện và Portfolio. Người dùng không phải tạo ba danh sách theo dõi riêng.

## 02 · Danh mục 20 tính năng

Mức công sức tương đối dựa trên phạm vi bản thử. **Nhỏ** dùng chủ yếu dữ liệu sẵn có. **Vừa** cần thêm lưu trữ hoặc xử lý dữ liệu. **Lớn** cần dịch vụ nền, dữ liệu lịch sử hoặc phân quyền mới.

### A. Đọc tin và hiểu đúng hợp đồng

| # | Tính năng | Bản thử đầu tiên | Công sức |
|---|---|---|---|
| 01 | Thẻ điều kiện YES/NO | Hiện hành động, ngưỡng, hạn chót, múi giờ và nguồn xác nhận. Bấm từng mục để đọc đoạn quy tắc gốc. | Vừa |
| 02 | Tìm điểm khác nhau | Đặt hai hợp đồng cạnh nhau, tô đậm “công bố” và “giao hàng”, hoặc “trên 5” và “từ 5 trở lên”. Chỉ so sánh giá trực tiếp khi điều kiện tương đương. | Vừa |
| 03 | Truy nguồn tin | Gom bài đăng lại theo nguồn chung. Hiện “7 bài, 1 thông cáo gốc” khi có đường dẫn xác thực. | Vừa |
| 04 | Báo ghép sai | Một chạm để báo sai đối tượng, sai thời hạn hoặc chỉ liên quan gián tiếp. Cho phép đề xuất hợp đồng phù hợp hơn. | Nhỏ |
| 05 | Câu hỏi chưa có thị trường | Lưu câu hỏi riêng từ bài báo chưa có hợp đồng phù hợp. Sau này gợi ý ghép và để người dùng xác nhận. | Vừa |

### B. Xây dựng kỹ năng dự đoán

| # | Tính năng | Bản thử đầu tiên | Công sức |
|---|---|---|---|
| 06 | Dự đoán trước khi xem giá | Ẩn báo giá trên toàn bộ luồng thử, lưu xác suất, lý do và thời điểm trước khi mở giá. Có nút bỏ qua. | Nhỏ |
| 07 | Điều gì khiến tôi đổi ý? | Lưu một điều kiện phản chứng và ngày xem lại. Cho phép giữ nguyên hoặc sửa dự đoán kèm lý do. | Nhỏ |
| 08 | Hộp thư “Có gì mới?” | Mỗi câu hỏi có một dòng thay đổi kể từ lần đọc cuối. Ưu tiên sửa quy tắc, nguồn mới và kết quả chính thức. | Vừa |
| 09 | Phòng luyện tập lịch sử | Dùng lại đường dẫn /practice cho 10 tình huống đã biên tập. Mở lần lượt từng mẩu tin và khóa dữ liệu tương lai. | Vừa |
| 10 | Bản đánh giá sau sự kiện | So sánh dự đoán đầu và cuối, tách độ chính xác khỏi lãi lỗ. Xem những lần đổi ý đã cải thiện kết quả ra sao. | Vừa |

### C. Quản lý danh mục và kiểm chứng kết quả

| # | Tính năng | Bản thử đầu tiên | Công sức |
|---|---|---|---|
| 11 | Lịch vốn khả dụng | Hiển thị bao nhiêu vốn có thể được giải phóng trong 7, 30, 90 ngày. Tách giờ đóng giao dịch, ngày dự kiến có kết quả và ngày tiền thực sự khả dụng. | Vừa |
| 12 | Kiểm tra khả năng thoát vị thế | Tận dụng sổ lệnh Polymarket để thử bán 25%, 50% hoặc 100% vị thế. Hiện tiền ròng, độ trượt giá, phần thiếu thanh khoản và tuổi báo giá. | Vừa |
| 13 | Giới hạn cá nhân | Đặt ngân sách mô phỏng theo tuần và theo sự kiện. Cảnh báo khi nhiều hợp đồng cùng sử dụng một ngân sách. | Nhỏ |
| 14 | Nhật ký giám sát | Đánh dấu lúc tab đóng, dữ liệu cũ hoặc thiếu giá. Chỉ rõ khoảng nào không thể xác nhận thanh lý. Sau đó mới thử giám sát nền phía máy chủ. | Nhỏ → Lớn |
| 15 | Biên nhận có thể đối soát | Từ một dòng P&L, mở lại giá khớp, phí, nguồn kết quả và thay đổi số dư. Xuất CSV tách riêng Paper, Devnet và Mainnet. | Vừa |

### D. Mở rộng sang nhóm và đối tác

| # | Tính năng | Bản thử đầu tiên | Công sức |
|---|---|---|---|
| 16 | Phòng dự đoán riêng | Nhóm 5–20 người trả lời độc lập rồi mới xem trung vị và mức phân tán. Mặc định ẩn danh trong nhóm. | Lớn |
| 17 | Bản đồ bất đồng | Khi nhóm chia hai luồng ý kiến, mỗi bên chọn bằng chứng quan trọng nhất và điều kiện khiến họ đổi ý. | Vừa |
| 18 | Thẻ dự đoán nhúng vào bài báo | Nhà xuất bản nhúng một câu hỏi, độc giả dự đoán rồi mở trang nguồn và điều kiện. Thử trên một trang mẫu trước. | Lớn |
| 19 | Bộ câu hỏi cho lớp học | Giảng viên chọn tình huống lịch sử, đặt hạn nộp và xem báo cáo tổng hợp. Không cần ví hay tiền thật. | Vừa |
| 20 | Hồ sơ nghiên cứu chia sẻ được | Xuất một chuỗi dự đoán có dấu thời gian và nguồn. Ẩn số dư, địa chỉ ví và ghi chú riêng. Phân biệt tuyển tập tự chọn với lịch sử đầy đủ. | Vừa |

## 03 · Thiết kế bản thử đầu tiên

### Thẻ điều kiện hợp đồng

Bắt đầu với 30 cặp hợp đồng dễ nhầm do người duyệt chọn. Hiển thị nguyên văn điều khoản quan trọng cạnh phần diễn giải tiếng Việt. Nếu thiếu quy tắc hoặc các nguồn mâu thuẫn, hiển thị “Chưa đủ thông tin” và đường dẫn gốc. Không tự xác nhận hai hợp đồng tương đương chỉ vì tiêu đề giống nhau.

**Điều kiện phát hành** — Người duyệt truy ngược được từng trường về nguồn gốc. Kiểm tra riêng múi giờ, dấu lớn hơn hoặc bằng, thay đổi quy tắc và trường hợp hủy. Mọi lỗi đảo nghĩa YES/NO trong bộ kiểm thử đều chặn phát hành phần diễn giải tự động.

### Dự đoán độc lập và lịch sử sửa đổi

Người dùng có thể thử ngay trên trình duyệt. Cần ghi rõ dữ liệu lưu trên thiết bị và cho phép xuất, xóa. Chỉ tính một lượt là dự đoán trước khi xem giá nếu BunnyWallet chưa hiển thị giá đó trong phiên thử. Không thể xác nhận người dùng chưa xem giá bên ngoài.

Mỗi phiên bản lưu mã nguồn thị trường, mã hợp đồng, phiên bản quy tắc, xác suất, thời điểm và lý do. Khóa chỉnh sửa sau hạn. Bản lưu cục bộ dùng để tự học. Hồ sơ công khai có xác minh cần dấu thời gian phía máy chủ.

### Hộp thư thay đổi

Bản đầu chỉ cần so sánh dữ liệu khi người dùng quay lại. Dùng ba nhóm “Cần xem lại”, “Có bằng chứng mới” và “Đã có kết quả”. Mỗi cập nhật dẫn tới nguồn và có nút đánh dấu đã đọc hoặc tắt theo dõi. Nếu chưa truy được nguồn ban đầu, ghi “Có thể trùng” thay vì tự gộp.

**Mẫu nội dung trong ứng dụng**

> **Ngày giao hàng vẫn chưa được xác nhận**  
> Công ty đã công bố thiết bị. Thông cáo chưa nêu ngày giao hàng đầu tiên.  
> Bạn dự đoán 65% vào thứ hai. Bạn đã đặt lịch xem lại vào ngày 15.  
> **Đọc thông cáo** · **Giữ 65%** · **Sửa dự đoán**

### Đánh giá sau sự kiện

Với kết quả nhị phân chính thức, dùng sai số Brier bằng bình phương chênh lệch giữa xác suất và kết quả 0 hoặc 1. Điểm thấp hơn tốt hơn. Ví dụ trên, nếu NO thắng thì sai số giảm từ 0,4225 xuống 0,1225. Một trường hợp chưa đủ để kết luận kỹ năng.

Tách dự báo đầu và cuối, luôn ghi số mẫu và thời gian còn lại trước hạn. Không chấm hợp đồng đang tranh chấp, hủy hoặc chia kết quả như một lần đoán sai. Không so với giá thị trường nếu thiếu báo giá cùng thời điểm.

## 04 · Trình tự triển khai và tiêu chí quyết định

| Giai đoạn dự kiến | Phạm vi | Quyết định sau thử nghiệm |
|---|---|---|
| Tuần 1–2 | Đo luồng hiện tại, chuẩn bị 30 cặp hợp đồng, thử thẻ điều kiện và báo ghép sai. Hiển thị trạng thái giám sát. | Người dùng có chọn đúng hợp đồng hơn không? |
| Tuần 3–6 | Dự đoán độc lập, lý do đổi ý, hộp thư trong ứng dụng và đánh giá sau sự kiện. | Người dùng có quay lại để xem xét dự đoán cũ không? |
| Tuần 7–12 | Truy nguồn, so sánh điều khoản, lịch vốn và khả năng thoát vị thế. | Tính năng nào giúp người dùng phát hiện nhầm lẫn trước khi đặt lệnh mô phỏng? |
| Tháng 4–6 | Hướng cá nhân gồm phòng luyện tập, biên nhận và giới hạn. Thử một nhóm riêng bằng dữ liệu mô phỏng. | Nhóm có tự tổ chức vòng dự đoán thứ hai không? |
| Tháng 7–12 | Chọn một hướng giữa lớp học, nhà xuất bản hoặc công cụ nghiên cứu cá nhân theo nhu cầu đã đo. | Chỉ mở rộng khi có người dùng lặp lại và đối tác sẵn sàng thử tiếp. |

Đây là thứ tự giả định cho một nhóm sản phẩm nhỏ. Chưa có ước lượng nhân lực hay cam kết ngày phát hành. Chưa cần xây đồng thời cả 20 tính năng.

## 05 · Đo giá trị thay vì đếm số lệnh

**Chỉ số chính** là tỷ lệ người có dự đoán đầu tiên quay lại trong vòng 7 ngày để đọc bằng chứng mới và xác nhận giữ hoặc sửa nhận định, hoặc xem kết quả chính thức. Mỗi người tính một lần. Chỉ tính nhóm đã đủ 7 ngày quan sát.

| Thử nghiệm | Cách đo | Ngưỡng đề xuất để tiếp tục |
|---|---|---|
| Thẻ điều kiện | Chia ngẫu nhiên người dùng thành hai nhóm làm cùng bài chọn hợp đồng. | Giảm ít nhất 25% số lần chọn nhầm theo tỷ lệ tương đối. |
| Dự đoán trước khi xem giá | Đo số người hoàn tất dự đoán đầu trên tổng số người mở trang sự kiện. | Tỷ lệ hoàn tất không giảm quá 5 điểm phần trăm so với luồng hiện tại. |
| Hộp thư | So sánh tỷ lệ quay lại có hành động trong 7 ngày giữa nhóm có và không có hộp thư. | Tăng ít nhất 5 điểm phần trăm, đồng thời theo dõi tỷ lệ tắt theo dõi. |
| Phòng riêng | Mời 5 nhóm chạy thử trong 4 tuần. | Ít nhất 3 nhóm tự mở vòng tiếp theo. Đây chỉ là tín hiệu định tính ban đầu. |

Các ngưỡng trên là mục tiêu thử nghiệm, chưa phải kết quả đo. Đo tỷ lệ nền trước, xác định cỡ mẫu và thời hạn trước khi chạy. Với lưu lượng thấp, ưu tiên kiểm thử có quan sát và ghi rõ chưa đủ dữ liệu để kết luận.

## 06 · Nền tảng dùng chung và giới hạn

- **Định danh.** Một sự kiện có thể liên kết nhiều hợp đồng. Giữ riêng mã sàn, mã hợp đồng, phiên bản quy tắc và trạng thái kết quả. Không tự gộp số dư giữa các môi trường.
- **Bằng chứng.** Lưu nguồn, thời điểm công bố và thời điểm BunnyWallet lần đầu thấy dữ liệu. Phòng luyện tập chỉ dùng thông tin có sẵn tại mốc đang mô phỏng.
- **Riêng tư.** Mặc định giữ kín nhận định, số dư và địa chỉ ví. Không gửi nội dung ghi chú vào dữ liệu phân tích hành vi. Chia sẻ cần bản xem trước và lựa chọn rõ trường công khai.
- **Giám sát.** Bản mô phỏng Polymarket hiện kiểm tra khi tab hiển thị. Khoảng trống không có dữ liệu phải được đánh dấu. Chỉ triển khai theo dõi nền sau khi có cơ chế đồng bộ vị thế được người dùng cho phép.
- **Phạm vi thương mại.** Giữ miễn phí điều khoản, nguồn, trạng thái dữ liệu và cảnh báo quan trọng. Thử nhu cầu trả phí cho lịch sử nâng cao, phòng riêng và báo cáo nhóm trước khi đặt giá.

## 07 · Căn cứ từ dự án

- [Đặc tả sản phẩm](BUNNYWALLET_PRODUCT_SPEC.md) mô tả Discover, ghi chú sự kiện, mô phỏng rổ và Portfolio.
- [Luồng Polymarket](POLYMARKET.md) mô tả sổ lệnh, giá bán theo độ sâu, tất toán và giới hạn giám sát khi đóng tab.
- [Lộ trình ghép tin](BUNNYWALLET_NEWS_MODEL_ROADMAP.md) nêu các thử nghiệm ghép tin và trường hợp nên trả kết quả rỗng.
- [Trang Practice](app/(workspace)/practice/page.tsx) đang chuyển hướng về trang chủ. Có thể dùng lại cho phòng luyện tập.
