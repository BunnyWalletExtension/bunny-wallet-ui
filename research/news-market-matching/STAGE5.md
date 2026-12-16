# Giai đoạn 5 · Kiểm định V3 và chạy thử Discover

[Mở trang duyệt](../../../output/news-market-matching/benchmark-v3/review/blind.html) · [Báo cáo thử nghiệm](../../../output/news-market-matching/benchmark-v3/REPORT.md) · [Giai đoạn 4](STAGE4.md)

[Bộ lọc hiển thị, báo cáo và cách bật bản xem thử](ABSTENTION.md). Trong nhật ký chạy song song, `rawTickers` là thứ hạng gốc và `proposed` là các hợp đồng sau lọc.

## Duyệt và tính điểm

Trang V3 dùng khóa lưu cục bộ riêng, trộn kèo và ẩn phần gợi ý. Đoạn căn cứ được điền sẵn từ tiêu đề, ghi chú tùy chọn. Khi xác nhận, các kèo chưa chọn trong mẫu nhận điểm 0. Nếu chưa đủ thông tin, chọn **Thiếu dữ liệu**. Nếu đã kiểm tra toàn danh mục mà không có kèo phù hợp, dùng **Kiểm tra tin không khớp** và xác nhận. Bấm **Xuất JSON** để lưu tiến độ.

Chạy từ thư mục này với Python và checkpoint của V2. Lệnh đầu ghi kết quả theo mã băm của bản nộp trong `benchmark-v3/reviewed/`, bao gồm số tin chưa chấm. Lệnh thứ hai kiểm tra tập dữ liệu và chạy lại các câu kiểm thử cũ trên danh mục mới.

```sh
.venv/bin/python -B v3_holdout.py --review ~/Downloads/bunny-v3-blind.json
HF_HUB_OFFLINE=1 .venv/bin/python -B v3_check.py
.venv/bin/python -B -m unittest -q
```

## Chạy song song với Discover

Thử trên máy phát triển. Mở hai terminal từ thư mục này. Terminal thứ nhất phục vụ truy vấn nội bộ bằng Granite với bộ nhớ đệm cho tiêu đề kèo công khai. Trọng số phải có sẵn. Dùng `--device cpu` nếu cần. Nếu không nạp được Granite, nhật ký sẽ ghi phương pháp dự phòng.

```sh
HF_HUB_OFFLINE=1 .venv/bin/python -B discover_shadow.py --port 8765
```

Terminal thứ hai chạy website. Đặt khóa Anthropic rỗng trong lệnh thử để luồng hiện tại dùng từ khóa và giữ nội dung tin trên máy. Với dịch vụ thử nghiệm, chỉ cấu hình cổng nội bộ. Không thêm biến này vào cấu hình dùng chung.

```sh
cd ../..
DISCOVER_SHADOW_PORT=8765 ANTHROPIC_API_KEY='' npm run dev
```

Mở một tin trong Discover và xem dòng `[discover-shadow]` ở terminal của Next.js. Dòng này có phương pháp, số kèo đủ điều kiện, hai danh sách ticker, độ trùng, cảnh báo theo từng vị trí và thời gian. Không ghi văn bản bài, ví hay giá vào nhật ký này. Sau khi Next trả phản hồi, lệnh `after` gọi dịch vụ Python. Không đặt biến cổng thì nhánh thử nghiệm tắt. Dừng cả hai terminal bằng Ctrl+C khi xong.

Dịch vụ chỉ nhận POST JSON tại `127.0.0.1`, giới hạn 2.500 kèo và 2 MB, từ chối yêu cầu cũ hơn 15 giây. Kiểm tra lại thời gian đóng sau khi mã hóa. Bộ nhớ đệm tối đa 5.000 tiêu đề. Thiết kế xử lý tuần tự phục vụ kiểm thử cục bộ. Luồng mua và kết quả hiển thị không lấy dữ liệu từ dịch vụ này.

Đo 51 lượt HTTP cục bộ khi dịch vụ đang chạy. Lượt đầu tách riêng. Cần đủ 500 kèo V3 còn hạn ít nhất 10 phút.

```sh
.venv/bin/python -B shadow_latency.py --port 8765
```

## Tạo một đợt kiểm định khác

Dùng thư mục mới. Mốc loại tin cũ và danh sách sự kiện cấm trùng trong mã hiện gắn với tập phát triển V2. Nếu đã dùng V3 để phát triển, cần cập nhật mốc và danh sách này trước đợt mới. Bước thu tải dữ liệu công khai. Các bước sau chạy cục bộ, dùng cấu hình MPS giống lần chạy V2.

```sh
root=../../../output/news-market-matching/v3-next
.venv/bin/python -B v3_holdout.py --root "$root" --freeze
.venv/bin/python -B v2_feeds.py --folder "$root/feeds"
.venv/bin/python -B v2_extra.py --folder "$root/extra"
.venv/bin/python -B v2_collect.py --folder "$root/capture"
HF_HUB_OFFLINE=1 .venv/bin/python -B v3_holdout.py --root "$root"
HF_HUB_OFFLINE=1 .venv/bin/python -B v3_check.py --root "$root"
```
