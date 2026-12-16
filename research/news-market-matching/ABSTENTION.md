# Discover · Chọn mức hiển thị sau khi xếp hạng

**15/12/2026 · Chỉ dùng để thử nghiệm.** Bản lọc hiện bỏ sót nhiều kèo trực tiếp. Giữ luồng mặc định đến khi kiểm định được khả năng tìm đúng và từ chối. [Điểm trước khi lọc](results/README.md) · [Chạy dịch vụ](STAGE5.md)

## Hành vi

| Kết quả | Phản hồi bản xem thử |
|---|---|
| `direct` | Tối đa 3 hợp đồng còn mở, mỗi sự kiện một hợp đồng. Chỉ lấy giá từ danh mục mà máy chủ vừa kiểm tra. |
| `event` | Tối đa 3 sự kiện. Hiện tên từ Kalshi khi tra được và mã sự kiện. Mảng hợp đồng rỗng, không có nút YES hoặc NO. |
| `abstain` | Không có ứng viên đủ căn cứ trong danh mục đã tra. Cả hai mảng đều rỗng. |
| Lỗi dịch vụ hoặc không thể kiểm tra danh mục | Bản xem thử báo lỗi. Khi riêng bộ mã hóa lỗi, dịch vụ dùng BM25 có trọng số và vẫn áp dụng các điều kiện hiển thị. |

[abstention.py](abstention.py) đọc tối đa 30 ứng viên theo thứ tự xếp hạng. Loại những cặp phát hiện mâu thuẫn về thực thể, đối tượng, kỳ, loại sự kiện hoặc đơn vị. Tên riêng, loại sự kiện, từ chung, ngày, số liệu và độ tương đồng Granite là các tín hiệu riêng. Quy tắc dùng 2 điểm cho chủ thể nhận diện được, 1 điểm cho trường hợp yếu hơn, cộng tối đa 1 điểm mỗi loại tín hiệu còn lại. Mốc thử là 3 điểm, cosine từ 0,87 đóng góp 1 điểm. Các điểm này chỉ để sàng lọc.

Một ticker còn cần khớp chủ thể, loại sự kiện và đủ điều kiện cụ thể. Chỉ có chung tên hoặc điểm vector cao chưa cho phép chọn ticker. Với giá, lãi suất, lạm phát và nhiệt độ, yêu cầu cả kỳ lẫn đại lượng. Khi chỉ thiếu ngưỡng có thể giữ ở cấp sự kiện. Không tạo mã sự kiện từ mã hợp đồng. Quy tắc hiện dùng tiêu đề và phần mô tả truy xuất, chưa hiểu đầy đủ điều khoản phân xử, thời gian tương đối hay quan hệ của mọi chủ thể.

## Thử cục bộ

Tại thư mục `research/news-market-matching`, mở dịch vụ bằng Python có checkpoint Granite như [hướng dẫn giai đoạn 5](STAGE5.md).

```sh
HF_HUB_OFFLINE=1 .venv/bin/python -B discover_shadow.py --port 8765
```

Từ cùng thư mục mở terminal thứ hai. Để xem thử ba mức hiển thị, chạy lệnh sau rồi mở một bài ở Discover.

```sh
cd ../..
DISCOVER_SHADOW_PORT=8765 DISCOVER_ABSTENTION=preview ANTHROPIC_API_KEY='' npm run dev
```

Cờ xem thử chỉ hoạt động khi Next.js chạy ở chế độ development. Khi chỉ đặt cổng, Next.js trả phản hồi cũ và đối chiếu kết quả ở máy chủ sau đó. Nhật ký chứa `rawTickers` trước lọc, `warnings` theo đúng thứ tự thô, `proposed` sau lọc, `mode` và `events`. Bỏ cả hai biến môi trường rồi khởi động lại để tắt. Bản xem thử bỏ qua nhánh Claude.

## Kết quả trên nhãn đã có

| Tập | Có điểm | Hit@3 trực tiếp trước → sau | Hiện ticker | Chỉ hiện sự kiện | Trả rỗng |
|---|---:|---:|---:|---:|---:|
| V2 phát triển | 86 | 44/49 → 5/49 | 5 | 31 | 50 |
| V3 ngẫu nhiên | 26 | 10/12 → 0/12 | 0 | 4 | 22 |
| V3 bất đồng | 15 | 5/6 → 0/6 | 0 | 5 | 10 |

Trên V2, 10 ticker được chọn đều có nhãn 2. Tất cả 31 tin chỉ hiện sự kiện có ít nhất một mã thuộc nhóm sự kiện đã biết liên quan. Trên V3, cả 9 tin chỉ hiện sự kiện cũng có ít nhất một mã như vậy. Điều này chưa chứng minh mọi sự kiện hiển thị đều đúng.

**Bộ lọc quá chặt.** Trên 18 tin V3 có nhãn trực tiếp, 6 tin chỉ còn sự kiện và 12 tin trả rỗng. Với ứng viên đầu tiên có nhãn 2 trong mỗi danh sách, 6 trường hợp thiếu dấu hiệu chủ thể, 4 thiếu loại sự kiện, 3 chỉ đủ bối cảnh, 3 thiếu kỳ, 1 khác loại sự kiện và 1 khác đại lượng. Đây là lý do của bộ lọc theo tiêu đề. Một số nhãn gốc vẫn cần đối chiếu. V3 đã được xem khi phân tích lỗi, nên kết quả lọc là kiểm tra hồi cứu. Cần một kỳ độc lập để xác nhận các thay đổi tiếp theo.

**Khả năng trả rỗng trên tin thật chưa xác định.** Giữ nguyên 34 tin V2 và 45 tin V3 thiếu dữ liệu, loại khỏi mẫu số. Không có mẫu âm xác minh toàn danh mục. Trong một phép thử riêng, chỉ giữ ứng viên đã được chấm 0 và loại cả sự kiện từng có điểm dương cho cùng tin. Với 72 danh sách V2 còn ứng viên, 65 lần trả rỗng và 7 lần hiện sự kiện. Hai nhóm V3 lần lượt trả rỗng 15/16 và 7/8. Không danh sách thử nào hiện ticker. Các danh sách rút gọn không đo được false show rate trên tin thật.

Khi so các mốc cosine trên V2, 0,84 giữ được ít nhất một sự kiện đã biết đúng ở 38 tin nhưng vẫn hiện sự kiện ở 14/72 danh sách chỉ có kèo điểm 0. Mốc 0,87 tương ứng 31 và 7/72, mốc 0,90 tương ứng 26 và 6/72. Chọn 0,87 để thử nghiệm và tiếp tục theo dõi, chưa dùng làm ngưỡng triển khai.

## Đo lại

Chạy trong môi trường V2 có checkpoint đã ghim và dữ liệu cục bộ V2, V3. Lệnh mặc định đọc bản xuất đã đóng băng. Có thể truyền `--review` với tệp V3 đã hoàn thành cùng phiên bản, và `--output` để chỉ định thư mục báo cáo khác.

```sh
HF_HUB_OFFLINE=1 .venv/bin/python -B abstention_eval.py
.venv/bin/python -B -m unittest -q
```

[abstention_eval.py](abstention_eval.py) giữ thứ hạng đã khóa, tính lại tín hiệu Granite ở top 50, so 6 cặp ngưỡng và 4 mức cosine trên V2. Mức 1,01 tắt điểm cosine. Tệp `summary.json` tách riêng các nhóm, lưu số trường hợp chưa chấm, và để `false_show_rate` là `null` khi chưa có mẫu âm. Tệp `decisions.jsonl` lưu mã tin và dấu vết từng ứng viên gồm ticker, mã sự kiện, điểm, đủ điều kiện ticker và lý do. Khi so với các kết quả khác, cần lưu ý danh mục thực của Discover chỉ bao gồm một phần Kalshi.
