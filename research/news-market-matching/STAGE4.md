# Giai đoạn 4 · Ưu tiên tên riêng trong truy xuất tin tiếng Anh

[Báo cáo trên 120 tin đã duyệt](../../../output/news-market-matching/benchmark-v2/stage4/REPORT.md) · [Dữ liệu V2](V2.md)

**Cấu hình ứng viên là `weighted_only`.** Dùng BM25 có trọng số và Granite đã đóng băng. Giữ BG để đối chiếu. Các cấu hình còn lại phục vụ phân tích. Chưa thay API của Discover.

## Chạy từ thư mục này

Dùng môi trường Python của V2, snapshot, thư mục run, controls, review, reviewed và bộ nhớ đệm vector đã tạo trước đó. Truy vấn mới cần bản Granite đúng revision trong cache Hugging Face cục bộ.

```sh
export HF_HUB_OFFLINE=1
.venv/bin/python -B -m unittest -q
.venv/bin/python -B stage4.py --query 'Will BTC hit $150K by June 2027?' --method weighted_only
.venv/bin/python -B stage4.py --query 'Will BTC hit $150K by June 2027?' --method full
.venv/bin/python -B stage4_eval.py
```

Hai lệnh truy vấn trả về JSON gồm tín hiệu của tin, top 3 có điểm từng nhánh, phần cộng hoặc trừ sau RRF và mã top 3 của BG. Truy vấn mẫu xếp kèo Bitcoin đạt 150.000 USD trước hoặc vào ngày 30/6/2027 ở vị trí đầu trên snapshot này. Không có tham số `--method` thì phần giải thích dùng `full`.

Muốn tái tạo toàn bộ thứ hạng ở thư mục mới, dùng các lệnh sau. Bước xếp hạng không đọc dữ liệu gán nhãn. Mặc định bộ chấm dùng bản nộp 120 tin. Thêm `--review đường_dẫn.json` để chấm bản xuất V2 mới cùng phiên bản, kết quả được tách theo mã băm của tệp.

```sh
out=$(mktemp -d)
HF_HUB_OFFLINE=1 .venv/bin/python -B stage4.py --output "$out"
.venv/bin/python -B stage4_eval.py --run "$out"
```

## Tám phần đã triển khai

1. **Nhận diện thực thể.** [entity_signals.py](entity_signals.py) dùng từ điển và quy tắc theo loại người, tổ chức, tài sản, đội, giải, sản phẩm, chỉ số và địa điểm. Tên mới nhiều từ và chữ viết tắt nhận trọng số thấp.
2. **Chuẩn hóa.** Gộp các cách viết như BTC, XBT và Bitcoin. Giữ tín hiệu theo chữ để so sánh. Giới hạn chữ hoa với một số từ đa nghĩa như US và SOL.
3. **BM25 có trọng số.** [entity_rank.py](entity_rank.py) giữ BM25 gốc, tăng điểm token thuộc tên chuẩn và thêm điểm một lần cho mỗi thực thể chung. Tên nhiều từ chia trọng số theo độ dài. Điểm thực thể dùng IDF giới hạn ở 6. Hệ số được đặt thủ công trong TERM_BOOST và ALIAS_WEIGHT.
4. **Loại sự kiện.** Khớp nhóm hành động như công bố lợi nhuận, phát hành sản phẩm và điều chỉnh lãi suất. Chưa phân tích đầy đủ chủ thể, phủ định hay chiều dự báo.
5. **Thời gian.** So sánh ngày, tháng, năm nêu rõ theo độ chi tiết chung. Giảm điểm khi mâu thuẫn. Chưa suy diễn thời gian tương đối hoặc toán tử trước, sau.
6. **Đại lượng.** Chuẩn hóa USD, số lượng có đơn vị, phần trăm, điểm cơ bản và nhiệt độ. 0,25 điểm phần trăm tương ứng 25 bps. So khớp ngưỡng theo đơn vị, chưa suy diễn điều kiện bất đẳng thức.
7. **Xếp hạng.** Ghép 50 kết quả mỗi nhánh với RRF, k = 60, lấy 30. Điểm cuối bằng RRF nhân với 1 cộng tổng điều chỉnh. Bản đầy đủ kết hợp thực thể với loại sự kiện, xét mâu thuẫn tài sản, đội, sản phẩm và chỉ số. Các mức điều chỉnh là điểm xếp hạng tương đối.
8. **Đo từng thành phần.** [stage4.py](stage4.py) kiểm tra lại Granite và BG so với V2 rồi ghi 14 bảng xếp hạng cho từng tin. [stage4_eval.py](stage4_eval.py) kiểm tra phiên bản, mã băm, phạm vi nhãn và so sánh trên cùng tập tin đủ nhãn ở mỗi độ sâu. Cột `judged10` đo tỷ lệ cặp có nhãn trong top 10 của từng cấu hình. [test_stage4.py](test_stage4.py) kiểm tra tín hiệu, đối chứng, giải thích và xử lý thiếu nhãn.
