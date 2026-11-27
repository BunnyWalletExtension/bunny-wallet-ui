# Kế hoạch hợp nhất giao diện mạng

## Vấn đề gốc

App chọn hai cây component khác nhau: Devnet dùng TokensPage/EarnPage/SwapPage/ActivityPage cũ với số dư Redux, lịch sử và APR minh họa; Surfpool dùng dữ liệu API và layout mới. Menu mạng dùng các mảng song song và hai dispatch tên/RPC; không hiện ở Swap. Bản preview web lại có header riêng, khiến khó kiểm tra trải nghiệm của extension.

## Thiết kế thực hiện

1. Một App shell, một WalletWorkspace cho cả Assets/Earn/Swap/Activity; đổi mạng giữ tab và ví, dùng cùng typography, card, modal, footer.
2. Registry duy nhất cho ID/tên/RPC/token/capability/explorer. Đổi tên mạng và RPC trong một reducer. Không cho nhập RPC vào request ký.
3. Surfpool giữ adapter API hiện có; Devnet/Testnet/Mainnet đọc RPC thật. Devnet/Testnet có SOL transfer và faucet; Mainnet đọc-only; Base chưa nối ví EVM nên không chọn được. Không hiện token mint mainnet như token được hỗ trợ ở Devnet.
4. Earn, swap và paymaster chỉ bật khi registry khai báo backend đã nối. Các tab vẫn có cùng vị trí; mạng chưa hỗ trợ có trạng thái rõ và nút chuyển Surfpool, không dùng mock yield/swap/activity.
5. Đổi mạng remount workspace theo network ID, abort request đọc và loại kết quả cũ. Mỗi action có lease; chỉ được chuyển mạng/tab/ví khi kết thúc hoặc hủy action. Lease lồng nhau không được mở khóa sớm.
6. Background lưu network epoch; thay mạng xóa quote và hủy quyền ký của request đang chờ. Native transfer chỉ dựng SystemProgram.transfer đúng owner/recipient/amount trên RPC cố định, một signer, blockhash và fee đã review. Không thêm raw signing hoặc nhận unsigned bytes tùy ý từ popup.
7. Menu dùng dialog native có focus/ESC/search/selected state, nhóm Test/Local/Main. Không có giá USD bằng0 hay ngôi sao giả. Xuất hiện trên cả bốn tab.

## Ma trận khả năng

| Mạng | Số dư/lịch sử | Gửi SOL | Faucet | Earn/Swap/Paymaster |
|---|---|---|---|---|
| Surfpool | API local thật | Paymaster hiện có | Bộ token test | Đã nối API local |
| Devnet | Public RPC | Dựng/ký trong vault |1 SOL theo hạn mức RPC | Chưa nối |
| Testnet | Public RPC | Dựng/ký trong vault |1 SOL theo hạn mức RPC | Chưa nối |
| Mainnet | Public RPC, SOL | Đọc-only | Không | Chưa nối |
| Base | Chưa nối EVM wallet | Không | Không | Không |

## Xác minh

- Unit: RPC/name thay đồng thời; lease lồng nhau; RPC tùy ý bị từ chối; epoch đổi đi rồi quay lại vẫn làm quote cũ hết hiệu lực.
- Native transfer: số nguyên lamports, đủ fee, đúng owner/network/recipient/amount/message/deadline. Background chuyển mạng sau prepare phải chặn submit trước broadcast.
- UI: giữ Assets/Earn/Swap/Activity khi đổi mạng, không còn demo data; khung và header giống nhau; Devnet không gọi localhost API/bot. Test request Devnet trả về chậm sau khi đã quay Surfpool, và offline không hiện số dư mạng trước.
- UX:375/400px, reduced motion, không cuộn ngang/che footer, chọn bằng bàn phím, search/ESC, menu có ở Swap; thử luồng paymaster local để kiểm tra không hồi quy.
- Build TypeScript/Vite và chạy các test vault cũ. Không dùng thao tác gửi thật trên public network làm kiểm thử UI tự động.
