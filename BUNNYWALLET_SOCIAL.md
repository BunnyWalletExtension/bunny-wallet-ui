# BunnyWallet Social | Đăng kèo, theo dõi và cùng thử chiến lược

**Đề xuất sản phẩm · 19/12/2026 · Chưa triển khai**

## Quyết định

Đưa bài đăng gắn với hợp đồng lên trang chủ. Tin tức trở thành nguồn để viết và kiểm chứng nhận định. Mỗi thành viên có thể tạo nhiều chiến lược công khai. Người khác theo dõi tác giả miễn phí hoặc chọn từng chiến lược để sao chép bằng ngân sách mô phỏng riêng. Bản đầu dùng Polymarket nhị phân, không đòn bẩy, không chuyển tiền cho chủ chiến lược.

**Đơn vị để thảo luận là bài đăng. Đơn vị để sao chép là lệnh đã khớp của một chiến lược.** Sửa bài, bình luận, lượt thích và ảnh chụp màn hình không bao giờ tạo lệnh.

## 1 · Trải nghiệm trên điện thoại

| Trang | Người dùng làm gì? |
|---|---|
| Bảng tin | Chuyển giữa Đang theo dõi, Khám phá và Tranh luận. Gom các bài cùng câu hỏi, hiện cả hai phía YES và NO. |
| Thị trường | Đọc điều kiện phân xử, xem tin gốc, các luận điểm trái chiều và kết quả chính thức. |
| Đăng kèo | Chọn đúng hợp đồng từ bài báo, thêm phía, lý do, nguồn, điều kiện đổi ý. Chọn chỉ đăng hoặc mở vị thế mô phỏng trong chiến lược của mình. |
| Chiến lược | Tìm theo chủ đề, thời gian giữ lệnh, mức sụt giảm và lịch sử. Xem chi phí thực tế của những người sao chép mô phỏng. |
| Danh mục | Tách lệnh tự đặt với từng chiến lược sao chép. Có nhật ký khớp, bỏ qua, thoát và nút dừng toàn bộ. |

### Một thẻ bài đăng mẫu

> **@linh · Công nghệ · Mô phỏng**  
> **Sản phẩm X có giao cho khách trước 30/6?**  
> Tôi chọn NO. Hãng mới mở đặt trước. Tôi sẽ xem lại khi có xác nhận giao lô đầu tiên.  
> Nguồn gốc · Quy tắc hợp đồng · 12 bình luận · 3 phản biện  
> **Chiến lược Ra mắt sản phẩm** · Mua NO ở 42¢ lúc 09:15 · Giá mua hiện tại 45¢  
> Theo dõi Linh · Xem chiến lược · Thử sao chép

Bấm “Thử sao chép” mở bản xem trước. Nếu chỉ theo dõi Linh, người đọc nhận cả bài công nghệ và thể thao. Nếu chọn sao chép “Ra mắt sản phẩm”, họ chỉ nhận lệnh mới thuộc chiến lược này. Không tự mua lại vị thế 42¢ đã mở trước đó.

## 2 · Thiết kế tính năng Copy Trader

Creator đặt tên, phạm vi thị trường, cách vào và thoát lệnh, vốn mô phỏng ban đầu và mức phân bổ tối đa. Một chiến lược có lịch sử riêng. Khi đổi phạm vi đáng kể, mở phiên bản mới và yêu cầu người theo sao chép xác nhận lại. Lưu trữ chiến lược cũ trên hồ sơ để tránh chỉ khoe thành tích tốt.

| Chế độ | Hành vi |
|---|---|
| Theo dõi | Hiện bài và cập nhật, không tạo lệnh. |
| Xác nhận từng lệnh | Mặc định. Hiện giá hiện tại, chênh lệch, số hợp đồng, phí và thời hạn xác nhận. Kiểm tra lại khi bấm. |
| Tự động mô phỏng | Bật riêng từng chiến lược sau khi kiểm thử máy chủ. Chỉ xử lý lệnh mới trong hạn mức. |

**Ví dụ.** An cấp 100 USD ảo cho chiến lược của Linh, tối đa 5 USD/lệnh, chấp nhận giá mua cao hơn tối đa 2¢. Linh dùng 10% giá trị danh mục trước lệnh để mua YES ở 42¢. An có mục tiêu 10 USD nhưng bị giới hạn còn 5 USD gồm phí. Nếu mua ở 43¢, thử tối đa 11 hợp đồng và giảm số lượng nếu phí vượt hạn mức. Ở 45¢, bỏ qua và ghi “Giá đã tăng 3¢”. Không dùng giá của Linh để tính lợi nhuận của An.

### Các tình huống quyết định niềm tin

- **Bán một phần.** Linh bán 50% số lượng đang giữ. An bán 50% số lượng thực có từ chiến lược đó, làm tròn xuống. Khi Linh thoát hết, thử đóng toàn bộ phần còn lại. Không bán vị thế An tự mua. Nếu thiếu thanh khoản, giữ trạng thái mở và cảnh báo.
- **Dừng sao chép.** Tạm dừng chặn lệnh mới và hủy yêu cầu chờ. Hiện lựa chọn tự quản lý phần còn lại hoặc xem trước đóng tất cả. Không mặc định bán. Không chạy bù tín hiệu đã lỡ.
- **Nhiều người cùng theo.** Mỗi lệnh nguồn có một ngân sách thanh khoản mô phỏng theo từng mức giá của ảnh chụp sổ lệnh. Phân bổ theo tỷ lệ nhu cầu hợp lệ, làm tròn và công bố phần không khớp. Không cấp toàn bộ cùng một độ sâu cho từng người rồi quảng bá kết quả như giao dịch thật.
- **Chống làm đẹp hồ sơ.** Bài nhận định lưu lịch sử đính chính. Lệnh do máy chủ ghi không sửa được qua giao diện. Ẩn nội dung vi phạm nhưng giữ số liệu giao dịch trong hiệu suất tổng hợp. Không cho lệnh sao chép phát tiếp thành lệnh nguồn.
- **Kết quả bất thường.** Chỉ tất toán một lần theo kết quả chính thức. Nếu tranh chấp hoặc chia kết quả chưa hỗ trợ, hiển thị chờ xử lý. Không tự coi là thua.

## 3 · Khác biệt đáng đầu tư

1. **Kết quả người sao chép.** Công bố lợi nhuận mô phỏng của chủ chiến lược cạnh trung vị của người theo trong cùng cửa sổ, số mẫu, tỷ lệ bỏ lỡ và chênh giá. Chỉ hiện tổng hợp khi có đủ người tham gia để giữ riêng tư. Tách người vào muộn và ghi rõ giả định khớp lệnh.
2. **Theo dõi thử trong 7 ngày.** Tạo danh mục ảo từ thời điểm đăng ký, mỗi ngày ghi lệnh đủ điều kiện và lệnh lỡ. Cuối tuần xem điều gì đã xảy ra với chính hạn mức mình đặt. Không tự chuyển sang chế độ khác.
3. **Bản phản biện.** Trích một luận điểm, gắn bằng chứng mới và chọn phía đối lập. Khi có kết quả, gom lại thành một bài học chung. Khuyến khích tác giả giải thích cả những lần sai.
4. **Độ trùng chiến lược.** Trước khi thêm creator thứ ba, cho thấy bao nhiêu vốn mô phỏng sẽ cùng phụ thuộc một sự kiện. Cho phép đặt trần theo sự kiện trên mọi chiến lược.
5. **Hồ sơ có ngữ cảnh.** Hiện số sự kiện độc lập, tuổi chiến lược, lãi đã chốt, lãi tạm tính sau phí, mức sụt giảm lớn nhất và tỷ lệ thiếu giá. Có thẻ “Chưa đủ dữ liệu”. Không xếp hạng chỉ bằng tỷ lệ thắng.

Bắt đầu với bảng tin theo thời gian, chức năng chặn, báo cáo và nhãn nội dung có tài trợ. Giữ kín số dư và danh tính người sao chép. Tránh thưởng cho creator chỉ dựa vào số lần khớp lệnh vì dễ tạo động cơ giao dịch quá mức.

## 4 · Kiến trúc và SQL

Đề xuất PostgreSQL làm nguồn dữ liệu chính cho mạng xã hội. Giữ dữ liệu mô phỏng cũ trên thiết bị dưới nhãn cá nhân. Không đưa lịch sử tự khai vào xếp hạng. Tách hoàn toàn khỏi tài sản ví, Vault và Mainnet.

**[Schema thử nghiệm gồm 10 bảng](bunny_social.sql)**

| Nhóm | Bảng | Vai trò |
|---|---|---|
| Thành viên | members, follows | Liên kết danh tính đã xác thực và quan hệ theo dõi |
| Nội dung | markets, posts, replies | Gắn bài với hợp đồng và luồng thảo luận |
| Chiến lược | strategies, leader_fills | Chủ sở hữu và lệnh nguồn do máy chủ mô phỏng |
| Sao chép | subscriptions, copy_attempts, paper_movements | Hạn mức, mỗi lần xử lý và biến động tiền ảo, số lượng |

**Luồng máy chủ đề xuất**

1. API xác thực người dùng từ phiên, kiểm tra chủ chiến lược và tải sổ lệnh từ nguồn. Không tin báo giá, phí hay kết quả khớp do trình duyệt gửi.
2. Lưu lệnh nguồn đã khớp với mã yêu cầu duy nhất. Worker đọc lệnh đã lưu, xử lý đúng thứ tự từng chiến lược và chỉ tạo yêu cầu cho đăng ký hợp lệ tại thời điểm phát sinh.
3. Khi xác nhận hoặc chạy tự động, khóa dòng đăng ký trong giao dịch PostgreSQL, kiểm tra lại trạng thái, độ mới của giá, mức lệch, số dư và số lượng còn giữ. Đảm bảo các thao tác dừng cũng dùng cùng khóa.
4. Ghi kết quả và biến động sổ cái trong một giao dịch. Khóa duy nhất cho cặp đăng ký và lệnh nguồn chống xử lý trùng. Dùng cùng mã sự kiện khi thử lại. Chỉ gửi thông báo sau khi giao dịch thành công.
5. Dịch vụ đối soát dựng lại số dư từ ngân sách ban đầu và sổ biến động. Không cộng trực tiếp USD ảo với số dư ví.

**Giới hạn của bản SQL.** Đây là khung dữ liệu cho thử nghiệm, chưa phải migration sản xuất. Đã thử tạo bảng, ghi một luồng mẫu và năm trường hợp vi phạm ràng buộc trên cả SQLite và PostgreSQL nhúng (PGlite) trong bộ nhớ. Chưa thử trên máy chủ PostgreSQL nhiều kết nối hoặc kiểm thử tải đồng thời. Trước thử nghiệm nhiều người cần bổ sung xác thực và phân quyền, kiểm soát ghi nối tiếp, lịch sử chế độ đăng ký, vốn và giá trị danh mục creator, lưu ảnh sổ lệnh, lịch sử điều khoản, kiểm duyệt và xử lý nền có thể phục hồi. Các giới hạn liên quan đến số dư, thời điểm đăng ký và thứ tự xử lý cần logic giao dịch riêng.

## 5 · Thứ tự ra mắt

| Giai đoạn | Phạm vi | Điều kiện chuyển bước |
|---|---|---|
| 1. Cộng đồng nhỏ | Mời 10 tác giả theo hai chủ đề. Đăng kèo, phản biện, theo dõi, chặn và báo cáo. | Có người quay lại đọc cập nhật và tác giả chủ động tổng kết cả kèo sai. |
| 2. Sao chép có xác nhận | Một sàn, danh mục ảo, nhật ký nguồn, sao chép từng lệnh, đóng một phần, dừng và đối soát. | Không nhân đôi lệnh khi thử lại, không chi âm, không bán nhầm vị thế khi hai chiến lược cùng chọn một hợp đồng. |
| 3. Tự động mô phỏng | Worker chạy khi đóng tab, giới hạn thanh khoản chung, thử theo 7 ngày, bảng so sánh kết quả. | Kiểm thử mất kết nối, giá cũ, tranh chấp, dừng đồng thời và khôi phục sau sự cố. |
| 4. Mở rộng | Nhóm riêng, bộ lọc theo hiệu quả sao chép, công cụ phân tích trả phí cho creator. | Chỉ mở khi dữ liệu đủ tin cậy. Giao dịch tiền thật là quyết định riêng ngoài kế hoạch này. |

**Chỉ số chính** là tỷ lệ thành viên mới theo dõi ít nhất một tác giả rồi quay lại trong 7 ngày để đọc cập nhật, phản biện hoặc xem kết quả. Theo dõi thêm số bài có bằng chứng, tỷ lệ tác giả tổng kết sau sự kiện, mức chênh kết quả người theo và số lỗi đối soát. Không dùng khối lượng sao chép làm thước đo duy nhất.
