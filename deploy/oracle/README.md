# Bunny Vault trên Solana Devnet

Worker theo dõi tất cả ví có vị thế đang mở trong pool tUSD 8AwNnybS36WTquqJxRhb9QgRzvrFgd6ZJLxRoE684XtW. Mỗi vòng đọc các Market và Position của Bunny Vault, lọc theo pool rồi nhóm theo Market PDA. Không cần nhập ticker hay ví. Tối đa bốn market được xử lý đồng thời. Vòng tiếp theo bắt đầu khoảng 11 giây sau khi hoàn tất vòng trước.

Worker tra condition ID trên Polymarket, đối chiếu lại PDA và dùng trung điểm giá mua/bán YES. Giá NO là phần bù. Phiên ký có thể gửi một cập nhật mới cho mỗi market, kiểm tra từng khoản vay, thanh lý khi giá hợp lệ và health factor ≤ 1, hoặc tất toán sau khi thị trường đóng theo quy tắc hợp đồng. Dữ liệu thiếu, lỗi RPC hoặc giá cũ có thể làm chậm quá trình này. Kiểm tra log nếu giá quá 30 giây. Chỉ xử lý market đã tạo trong pool và ánh xạ được tới Polymarket.

## Cài đặt mô phỏng

VPS Linux có systemd 252+, Node.js 24 tại /usr/bin/node và npm. Cần HTTPS tới Gamma, CLOB, Solana Devnet và WebSocket tới RPC khi xác nhận giao dịch. Không mở cổng web. Giải nén vào thư mục mới, chạy npm dưới tài khoản triển khai.

```sh
mkdir bunny-oracle
tar -xzf bunny-oracle-linux.tar.gz -C bunny-oracle
cd bunny-oracle
npm ci --omit=dev --ignore-scripts
node --env-file=devnet.env scripts/poly-oracle.mjs --pool
sudo mkdir -p /opt/bunny-oracle
sudo cp -R scripts lib node_modules package.json devnet.env /opt/bunny-oracle/
sudo install -m 0644 bunny-oracle.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl start bunny-oracle.service
sudo journalctl -u bunny-oracle.service -f
```

Mặc định chỉ đọc và mô phỏng liên tục. Dòng Simulated không phải chữ ký giao dịch. Dừng bằng `sudo systemctl stop bunny-oracle.service`. Có thể đặt SOLANA_DEVNET_RPC_URL trong file môi trường riêng tư nếu dùng RPC riêng.

## Phiên ký tùy chọn

Không có khóa trong gói. Chưa bật ký. Không đưa ví cá nhân, .env.local hay khóa faucet vào gói. Pool hiện gắn với khóa oracle cũng dùng giao dịch. Nếu không chấp nhận rủi ro cấp quyền ví đó cho VPS, giữ chế độ mô phỏng. Oracle mới cần pool tương ứng hoặc thay đổi hợp đồng.

File live.conf.example minh họa drop-in systemd dùng LoadCredential và --send. Chỉ cài sau khi có quyết định riêng về quyền ký. Không chạy song song hai signer cho cùng pool. Giới hạn mỗi phiên ký là một giờ hoặc 0,02 SOL Devnet, tùy điều kiện nào đến trước. Không tự động khởi động lại để đặt lại ngân sách. Giới hạn này áp dụng cho poly-oracle.mjs trên máy cá nhân. Kiểm tra chữ ký và lỗi trong journal. Phiên ký ghi trạng thái /var/lib/bunny-oracle/poly-oracle.json. Giao diện trên Mac đọc trạng thái cục bộ riêng, không tự đồng bộ trạng thái VPS. Giá và trạng thái vị thế đã xác nhận được đọc từ Devnet.

## Bot ký giá được ủy quyền trên Devnet

Service `bunny-mark.service` chạy riêng với Node 24, dùng ví phí riêng trên máy chủ và chỉ tương tác với pool tUSD đã cấu hình. Không chép khóa oracle, faucet hay ví người dùng lên máy chủ. Chương trình giữ nguyên địa chỉ pool và lưu quyền ký tại PDA tạo từ `mark-permission` và địa chỉ pool. Người được ủy quyền có thể thay đổi giá và qua đó ảnh hưởng đến thanh lý. Họ không có quyền rút tiền của ví hoặc xác định kết quả thị trường.

- Tệp `/etc/bunny-mark/signer.json` chỉ cho root đọc. systemd cấp bản sao chỉ đọc qua LoadCredential.
- Tệp `/etc/bunny-mark/public.env` có biến MARK_DELEGATE chứa địa chỉ công khai của ví bot. Tệp `/opt/bunny-mark/devnet.env` chỉ chứa hai địa chỉ công khai của oracle gốc và mint.
- Chạy thử từ /opt/bunny-mark bằng `./node --env-file=devnet.env --env-file=/etc/bunny-mark/public.env scripts/delegated-keeper.mjs` với quyền đọc tệp cấu hình công khai. Chế độ này không ký.
- Kiểm tra bằng `sudo systemctl status bunny-mark` và `sudo journalctl -u bunny-mark -n 60 --no-pager`. So sánh số lượng vị thế, dòng checked, số lamports và chữ ký giao dịch. Các thông báo sent cần đối chiếu với trạng thái Devnet.
- Điểm giá mới được gộp tối đa 6 thị trường mỗi giao dịch. Mỗi vòng bắt đầu cách nhau khoảng 15 giây khi RPC ổn định. Bot đọc lại giá đã xác nhận trước khi xét thanh lý. Khi không có vị thế mở, bot gửi heartbeat để ứng dụng cho phép lệnh đầu tiên.
- Nguồn giá, RPC và số dư SOL đều ảnh hưởng đến khả năng hoạt động. Bot không tự nạp SOL. Hạn mức chi thực tế là số dư của ví bot. Kiểm tra số dư thường xuyên. Khi ví cạn phí, service vẫn chạy nhưng không gửi được giá mới.
- Chế độ này không tự tạo hay phân xử thị trường. Việc tất toán khi thị trường kết thúc cần thực hiện riêng.
- Nếu cần dừng, dùng `sudo systemctl disable --now bunny-mark`. Để vô hiệu hóa quyền ký trên chuỗi, trên Mac chạy lệnh dưới đây từ thư mục website. Bỏ --send để chỉ mô phỏng.

```sh
POLY_DEVNET_ORACLE_FILE="$HOME/.config/solana/id.json" node --env-file=.env.local scripts/set-mark-delegate.mjs revoke --send
```

Để đổi khóa, thu hồi khóa cũ trước, tạo khóa mới riêng trên máy chủ và thay địa chỉ trong public.env. Trên Mac thay revoke bằng địa chỉ công khai mới và kiểm tra mô phỏng trước khi ký. Không dùng --fund-new khi không chủ đích cấp 0,1 SOL Devnet. Sau khi xác nhận quyền, khởi động lại service rồi kiểm tra thời gian cập nhật trên chuỗi.
