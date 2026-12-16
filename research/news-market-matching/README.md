# Ghép tin tiếng Anh với hợp đồng dự đoán

[Xem số liệu tổng hợp trong repo](results/README.md) · [Roadmap](../../BUNNYWALLET_NEWS_MODEL_ROADMAP.md)

## Ba hướng nghiên cứu sau V3

- [Tối ưu ghép tin với kèo](MATCHING_OPTIMIZATION.md) tập trung vào tìm ứng viên, xếp hạng và chọn mức hiển thị.
- [Phân loại và lọc chủ đề cho News và Market](../topic-filtering/README.md) có bộ nhãn, phương pháp và đánh giá riêng cho từng loại nội dung.
- [Tìm kiếm tương đồng ở quy mô lớn](../similarity-search/README.md) tập trung vào tốc độ, bộ nhớ và độ mới của kết quả khi danh mục thay đổi.

## Tài liệu các vòng đã chạy

Các liên kết tới `../../../output/` trỏ đến tệp cục bộ. Dữ liệu RSS, nhãn chi tiết và trọng số mô hình nằm ngoài repo. Dịch vụ chạy song song dùng checkpoint Granite trên máy và danh sách kèo của Discover.

**Giai đoạn 5 · Kiểm định theo thời gian và chạy thử Discover.** [Duyệt độc lập 86 tin V3](../../../output/news-market-matching/benchmark-v3/review/blind.html) · [Hướng dẫn](STAGE5.md) · [Kết quả chạy thử](../../../output/news-market-matching/benchmark-v3/REPORT.md)

**Giai đoạn 4 · Truy xuất theo tên riêng.** [Cách chạy 14 cấu hình](STAGE4.md) · [Báo cáo trên 120 tin](../../../output/news-market-matching/benchmark-v2/stage4/REPORT.md)

**V2 · 12 chủ đề, Kalshi và Polymarket.** [Duyệt 240 tin](../../../output/news-market-matching/benchmark-v2/review/assisted.html) · [Cách chạy và chấm V2](V2.md) · [Báo cáo](../../../output/news-market-matching/benchmark-v2/REPORT.md)

## V1 · Pilot Kalshi

Chạy từ thư mục này với Python 3.9 trở lên và curl. Trên máy hiện tại dùng `/usr/bin/python3` vì hai bản Homebrew gặp lỗi liên kết thư viện XML. Không cần API key. [Roadmap](../../BUNNYWALLET_NEWS_MODEL_ROADMAP.md) · [Báo cáo lần đầu](../../../output/news-market-matching/benchmark-v1/PILOT_REPORT.md)

## Dựng lại từ bản thu có sẵn

```sh
/usr/bin/python3 -B build.py
/usr/bin/python3 -B -m unittest -v
```

Đầu vào gồm [CSV X](../../../output/news-market-matching/pilot-posts.csv), [catalog quý IV](../../../output/senthos-reproduction/kalshi-cohort-2026-q4/market-selection.json) và các thư mục `captures`, `checks`, `feeds`, `headlines` ở `output/news-market-matching/benchmark-v1/` trong workspace. Dữ liệu nằm ngoài Git của website. Nếu chỉ sao chép repo, cần đem theo các tệp đầu vào này để tái tạo đúng phiên bản pilot.

`build.py` chạy offline. Nó chọn bản kiểm tra nguồn và catalog lịch sử hoàn chỉnh mới nhất, giữ các snapshot quan sát được qua từng lượt, rồi tạo lại các bảng dẫn xuất trong cùng thư mục. Để đóng băng một vòng đánh giá, lưu riêng cả thư mục dữ liệu kèm manifest trước khi cập nhật. Gọi lại nguồn trực tuyến có thể trả nội dung khác.

## Thu thêm dữ liệu

```sh
/usr/bin/python3 -B collect.py pilot
/usr/bin/python3 -B collect.py snapshot --count 3 --interval 300
/usr/bin/python3 -B build.py
/usr/bin/python3 -B -m unittest -v
```

- `pilot` lấy tiêu đề RSS, chụp catalog đủ hai endpoint, kiểm tra embed X và hai nguồn thông cáo cùng BLS. Có thể chạy riêng `sources`, `feed`, `headlines`. Chạy `snapshot` sau khi đã thu nguồn để có mốc đọc lại.
- `snapshot` chỉ lấy endpoint hiện hành của năm series. Mặc định chạy một lượt. Ví dụ trên chạy ba lượt, nghỉ 300 giây sau mỗi lượt trừ lượt cuối. Tiến trình kết thúc sau số lượt đã định. Không cài dịch vụ nền.
- Mỗi lượt ghi vào thư mục UTC mới. Trang API nén gzip, mã SHA-256 tính trên nội dung đã giải nén. Chỉ các thư mục có `index.json` hoàn chỉnh được xét. Bản thu dở không được dùng để suy ra danh sách rỗng.
- Chạy lại các kiểm thử sau khi sửa nguồn. Hai kiểm tra số bài 15 và số bài có ứng viên 9 cố định theo CSV pilot. Nếu thay cohort cần cập nhật mốc đối chứng sau khi soát.
- Với X, bộ thu kiểm tra ID, tác giả, ngôn ngữ và sự hiện diện của nội dung qua oEmbed. CSV giới hạn phạm vi lưu ở URL và ghi chú nên không lưu HTML hoặc văn bản X. Giữ nguồn lỗi và lý do trong `checks`. Muốn bổ sung X vào bộ chấm cần dữ liệu có phạm vi sử dụng phù hợp và xác nhận phiên bản tại mốc cần chấm.

## Đưa vào bộ tìm kiếm

1. Chọn một trong hai tệp truy vấn. `queries.jsonl` là thử tìm tài liệu theo nội dung. `reread.jsonl` mô phỏng mở lại cùng bài tại snapshot gần nhất. Không cộng số hàng của hai tệp để tính số bài.
2. Tra `snapshot_id` trong `snapshots.jsonl`. Chỉ chọn các `doc_ids` của snapshot đó trong `corpus.jsonl`, kể cả khi xây thống kê BM25. `corpus.jsonl` có nhiều phiên bản nếu điều khoản thay đổi.
3. Truy vấn chỉ dùng `text`. Tài liệu dùng `title` và `text`. Loại ID, đường dẫn, trạng thái, nhãn nguồn và thời gian thu khỏi đầu vào. Chỉ dùng các trường này để nối bảng hoặc kiểm tra thời gian. Giữ cùng nguồn và cùng cụm biến cố trong một tập khi chia dev/test sau này.
4. `reconstructed` lấy tài liệu đã tạo và mở trước hoặc tại mốc tra, cho phép kèo đã đóng. Dữ liệu điều khoản thu muộn chỉ hỗ trợ chẩn đoán. `observed` chọn các hợp đồng active còn trong giờ, chưa đến mốc phân xử và không bị cờ soát điều khoản. Mốc tra là lúc nhận trang hiện hành cuối cùng. Nếu có trang hiện hành cũ hơn 300 giây, loại cả snapshot khỏi việc ghép bài đọc lại. Không dùng trạng thái của snapshot hiện tại để suy ra quá khứ.
5. Hai tệp chưa có nhãn chuẩn. Trước khi chấm cần người đọc xác minh nguồn, đối chiếu điều khoản và gán nhãn cho từng cặp. Không dùng số ứng viên trong bảng kiểm làm nhãn đúng.

## Chạy bộ truy xuất

Keyword và BM25 chạy với Python và Node 22.18 trở lên. Nhánh keyword gọi trực tiếp `rankMarkets` của website, dùng tiêu đề và bỏ ngữ cảnh chủ đề để mọi phương pháp nhận cùng văn bản truy vấn. BM25 dùng tiêu đề và điều khoản, với thống kê tính riêng cho từng snapshot.

```sh
python3 -B retrieve.py --methods K B
python3 -B -m unittest -v
```

Với các nhánh vector, dùng Python 3.12 và cài từ `requirements-retrieval.txt`. Ba checkpoint tải một lần vào `output/news-market-matching/checkpoints/`. Có thể đổi thư mục bằng `--checkpoints` ở cả hai lệnh.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements-retrieval.txt
.venv/bin/python -B checkpoints.py G R M
.venv/bin/python -B retrieve.py --device cpu
```

Chạy lần lượt từng checkpoint, mặc định batch 16 cho corpus và một bài mỗi lần đo. Máy có MPS có thể chọn `--device mps`. Khi cần thử từng cấu hình, dùng `--methods K B G BG`, `--methods R BR` hoặc `--methods M BM`. Dense ranking dùng tìm chính xác. BM25 và dense lấy tối đa 50 ứng viên mỗi nhánh, RRF hợp nhất với k = 60, tệp kết quả lưu tối đa 30 hàng cho mỗi truy vấn. Điểm của các nhánh có thang đo riêng.

Kết quả nằm ở `benchmark-v1/runs/<UTC>/`. Chỉ sử dụng thư mục có manifest hoàn chỉnh. Mỗi tệp JSONL ghi ID bài, snapshot, thứ hạng, ticker và điểm nếu phương pháp có xuất điểm. Tệp hybrid giữ điểm và hạng của mỗi nhánh đóng góp. Manifest ghi checksum dữ liệu, revision, cách tính điểm, thời gian xây index và p50/p95 truy xuất trong tiến trình đã nạp model. Ngữ cảnh của các thời gian đo chỉ gồm truy xuất cục bộ. Các thời gian hybrid cộng thời gian hai nhánh và phép hợp nhất. Mã chạy lại tự dùng vector đã lưu cho văn bản giống hệt. Cache phân theo revision, độ dài, thiết bị, batch và phiên bản thư viện.

Vector của catalog được lưu theo mã băm nội dung sau mỗi 16 batch. Với batch mặc định, mỗi nhóm gồm tối đa 256 văn bản. Nếu phiên làm việc bị ngắt, chạy lại lệnh truy xuất với cùng cấu hình để dùng các nhóm đã lưu. Để chạy hoàn toàn offline sau khi tải đủ checkpoint, đặt `HF_HUB_OFFLINE=1`.

Chạy kiểm tra sau khi đã tạo đủ tám tệp. Đối số đầu là thư mục chứa manifest vừa tạo. Thêm `--previous` kèm đường dẫn một lần chạy trước để so thứ hạng và điểm từng truy vấn nếu dữ liệu đầu vào trùng khớp.

```sh
.venv/bin/python -B -m unittest -v
.venv/bin/python -B verify_run.py ../../../output/news-market-matching/benchmark-v1/runs/pilot-2026-12-14-cpu
```

Bộ kiểm tra đối chiếu checksum, mốc truy vấn, danh sách ứng viên, thứ hạng, ticker, công thức RRF và đóng góp từng nhánh trong 30 vị trí đã lưu. [Kết quả giai đoạn 2](../../../output/news-market-matching/benchmark-v1/RETRIEVAL_REPORT.md)

## Giai đoạn 3 · Gán nhãn và đánh giá

### Duyệt nhanh với gợi ý

[Mở 24 tin ưu tiên trong trình duyệt](../../../output/news-market-matching/benchmark-v1/benchmark/assisted.html). Trang chạy cục bộ và tự lưu sau mỗi lần sửa. Mỗi lượt gắn với một mốc tra cứu cụ thể. Một tin có thể có kết quả khác nhau giữa A và B.

1. Đọc tin, mốc thời gian và lý do máy đề xuất. Mở nhóm để xem điều khoản. Chọn điểm nhóm hoặc sửa từng ticker. Điểm riêng được ưu tiên ngay cả khi đổi điểm nhóm. Dùng “Xem … nhóm điểm 0” để rà ứng viên bị bỏ sót.
2. Kiểm tra đoạn trích. Ghi chú là tùy chọn. Bấm “Xác nhận và tiếp tục” khi đã đồng ý. Khi thiếu căn cứ, chọn “Chưa đủ dữ liệu” và xác nhận. Dùng “Sau” để tạm bỏ qua.
3. Nếu chưa thấy kèo phù hợp, mở toàn bộ catalog để kiểm tra cả các sự kiện ngoài mẫu. Chỉ bấm “Đã soát hết · Không khớp” sau khi tra toàn bộ danh sách. Xác nhận này đặt lại tất cả điểm về 0.
4. Bấm “Xuất JSON” để lưu `bunny-assisted.json`. Có thể nhập lại đúng phiên bản ở “Mở bản đã lưu”. Đổi sang “Tất cả 94 lượt” để duyệt thêm, tiến độ được giữ chung giữa hai danh sách. Trang duyệt độc lập lưu riêng.
5. Chạy lệnh dưới đây trong thư mục này với tệp vừa xuất để chấm tám cấu hình. Kết quả ở `benchmark/reviewed/<hash>/`, có nguồn `reviewer_assisted`. Bản nháp và lượt chưa rõ được loại khỏi qrels. Kiểm tra mẫu số từng chỉ số trong `scores.json`.

```sh
.venv/bin/python -B benchmark.py --review ~/Downloads/bunny-assisted.json
```

Chạy `.venv/bin/python -B benchmark.py` để tạo lại hai trang, gợi ý trong `auto-labels.jsonl` và danh sách ưu tiên trong `manifest.json`. Mỗi dòng gợi ý chỉ ghi nhóm dương và điểm riêng. Trang điền 0 tạm cho các nhóm khác trong mẫu và để trống các nhóm ngoài mẫu. Phiên bản gợi ý thay đổi khi nội dung gợi ý hoặc hàng đợi thay đổi. Hãy sao lưu JSON trước khi thay quy tắc.

`auto_label.py` đọc văn bản tiếng Anh, thời gian nguồn và điều kiện kèo thuộc từng snapshot. Quy tắc hiện hỗ trợ CPI Mỹ, lãi suất Fed và thời lượng đóng cửa chính phủ Mỹ. Các mốc suy từ lịch đóng hoặc RSS cần người kiểm tra. Kết quả truy xuất được dùng để lập mẫu và ưu tiên tin có bất đồng. Bộ đề xuất không đọc điểm xếp hạng hay nhãn tạm theo mã tin. Pipeline hiện dùng dữ liệu pilot đã cố định ở giai đoạn 3.

Trong 24 tin có 15 ca ưu tiên theo chủ đề, 3 ca dự kiến ngoài phạm vi và 6 ca lấy ngẫu nhiên, đã loại trùng theo nguồn. Mẫu này giúp kiểm tra quy tắc và ước lượng công duyệt. Để đo độ đồng thuận độc lập, nhờ người thứ hai dùng trang ẩn gợi ý và đối chiếu các cặp đã chấm chung.

### Duyệt độc lập và đối chiếu

[Mở trang duyệt bằng trình duyệt](../../../output/news-market-matching/benchmark-v1/benchmark/review.html) · [Báo cáo pilot](../../../output/news-market-matching/benchmark-v1/benchmark/BENCHMARK_REPORT.md)

1. Chọn tin và đọc mốc tra cứu. Mở từng nhóm để xem điều khoản. Chấm 2 khi đủ căn cứ đối chiếu một điều kiện cụ thể, 1 khi liên hệ gián tiếp hoặc chỉ xác định được sự kiện, 0 khi sai đối tượng, kỳ hay điều kiện. Điểm nhóm áp dụng cho các ticker cùng event trong snapshot. Điểm riêng của ticker được ưu tiên.
2. Tra toàn catalog để tìm ứng viên bị bỏ sót. Chỉ kết luận không khớp sau khi kiểm tra toàn phạm vi. Nếu thiếu thời gian, văn bản hay điều khoản để quyết định, chọn “Chưa đủ dữ liệu”. Trích dẫn đoạn tin khi có liên hệ. Ghi chú là tùy chọn.
3. Xác nhận từng tin. Bản nháp nằm trong trình duyệt. Dùng “Xuất JSON” để giữ một bản có thể chuyển máy. Dùng “Mở bản đã lưu” để tiếp tục. Với lượt độc lập, bắt đầu ở hồ sơ trình duyệt riêng và tránh xem nhãn tạm hoặc bảng điểm trước khi chấm.
4. Chấm bản xuất từ thư mục chứa mã nghiên cứu. Thay đường dẫn ví dụ bằng nơi lưu tệp đã xuất. Lệnh thứ hai đo độ đồng thuận nếu có hai bản duyệt cùng phiên bản.

```sh
.venv/bin/python -B benchmark.py --review ~/Downloads/bunny-review.json
.venv/bin/python -B benchmark.py --review ~/Downloads/first.json --second ~/Downloads/second.json
```

Khi nhập nhãn, chương trình ghi vào `benchmark/reviewed/<hash>/`. Lượt chưa hoàn thành hoặc chưa rõ nằm ngoài mẫu số chất lượng. Với hai bản, Cohen’s kappa chỉ dùng cặp trong danh sách chung có điểm ở cả hai bản. Kappa để trống khi mẫu số bằng 0. Thời gian thao tác tính từ tương tác với trang và giới hạn mỗi khoảng nghỉ ở 30 giây.

### Tái tạo điểm pilot

Các lệnh dưới đây dùng bảng xếp hạng đã tạo ở giai đoạn 2 và thư mục dữ liệu `benchmark-v1`. Khi đã có `benchmark/controls/run/manifest.json`, chỉ cần hai lệnh cuối. Bộ câu hỏi kiểm thử trong `control_queries.py` dùng lại vector của snapshot 634 kèo và có đáp án riêng. Nếu lấy lại dữ liệu ở thời điểm khác, hãy giữ bản pilot đã đóng băng cùng cả thư mục runs và các checksum.

```sh
.venv/bin/python -B control_queries.py
.venv/bin/python -B retrieve.py --data ../../../output/news-market-matching/benchmark-v1/benchmark/controls --output ../../../output/news-market-matching/benchmark-v1/benchmark/controls/run
.venv/bin/python -B benchmark.py
.venv/bin/python -B -m unittest -v
```

- `benchmark/provisional/` chứa nhãn tạm theo quy tắc của trợ lý, `benchmark/controls/scores/` chứa kết quả bộ kiểm thử. Mỗi thư mục có qrels TSV, nhãn và trạng thái cấp bài, điểm từng lượt, bảng CSV cùng tệp JSON có mẫu số và trung bình theo cụm.
- `score` trong `evaluate.py` nhận danh sách ticker đã truy xuất theo doc_id và danh sách thực sự hiển thị nếu có. Lần pilot mô phỏng hiển thị ba kết quả đầu. Chỉ tính nDCG cho truy vấn có nhãn dương và đủ điểm trong các vị trí được chấm. Recall đầy đủ yêu cầu soát hết catalog. Với các cặp đã biết, xem `recall30_known`.
- Hồ sơ người duyệt dùng cùng phiên bản dữ liệu, câu hỏi và danh sách cặp. Khi nhận thêm model, cần tạo lại danh sách, chấm thêm các cặp mới và dùng cùng bộ nhãn cho mọi đối chứng.
