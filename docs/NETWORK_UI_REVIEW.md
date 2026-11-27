# Kết quả hợp nhất UI Devnet và Surfpool

Ngày kiểm tra:26/11/2026. Kế hoạch: NETWORK_UI_PLAN.md.

## Nguyên nhân và thay đổi

Devnet trước đây mở bốn màn hình demo, Surfpool mở workspace/API khác. Không phải do chọn RPC tự làm thay đổi giao diện. Đã bỏ nhánh render theo Surfpool trong App, dùng một WalletWorkspace cho Assets/Earn/Swap/Activity và cho cả preview web lẫn extension.

Registry src/networks/catalog.ts giữ ID/tên/RPC/capability/token/explorer. Redux đổi mạng và RPC trong cùng reducer. Menu native dialog hiện ở cả Swap, có selected state, search, focus/ESC; Base chưa nối EVM nên không chọn được. Lựa chọn được lưu và URL preview cập nhật đúng mạng.

Devnet/Testnet đọc SOL và lịch sử thật từ public RPC; native transfer có chuẩn bị review và ký qua vault trên endpoint cố định. Mainnet hiện đọc-only, SOL-only. Earn/Swap/Pro/paymaster vẫn chỉ nối Surfpool: UI báo chưa hỗ trợ và có nút chuyển mạng, không dựng APR/giao dịch giả.

Đã bỏ Redux balance và overlay approve ngẫu nhiên khỏi cây app hoạt động. Bốn file page cũ là wrapper tương thích của cùng workspace. Không chỉnh mã hóa vault hoặc mật khẩu.

## An toàn khi chuyển mạng

- Workspace được tách lifetime theo network ID; abort request đọc và loại kết quả trả muộn. Giữ ví và tab; xóa form, quote và thông báo của mạng trước.
- Lease giao dịch khóa cả menu mạng/tab/chọn ví. Các thao tác Pro lồng nhau giữ lease riêng, không mở khóa sớm khi một thao tác con kết thúc.
- Background có network epoch, từ chối signing context cũ kể cả đổi đi rồi quay lại. Native review gắn owner/network/amount/recipient/message/blockhash/expiry; không có API nhận raw transaction tùy ý từ popup để ký.
- Review paymaster chưa submit bị hủy khi đổi context. Trusted-popup gate và giới hạn fee payer/signer vẫn giữ nguyên.
- Native public submission giữ signature trước broadcast, có pending/failed/expired state, không tự phát sinh transaction thay thế. Review/status native hiện ở memory của service worker; cần durability sâu hơn trước khi mở Mainnet gửi tiền.

## Xác minh đã thực hiện

- TypeScript và test script: bốn nhóm network mới, một ca tích hợp background network-switch,17 kiểm tra vault cũ và các suite paymaster/background/managed/assets/swap đều qua. Log đầy đủ kèm theo.
- Devnet thực trên browser đọc được số dư0 SOL của ví disposable; quan sát4 request public RPC và0 request API/bot local trong khoảng kiểm tra.
- Dùng một response fixture cố ý trả chậm và bỏ qua abort: signal đã abort, dữ liệu123456 SOL trả muộn không ghi đè số dư Surfpool. Fixture chỉ nằm trong phiên kiểm thử browser, không đưa vào mã app.
- Inject lỗi kết nối Devnet trong browser: số dư là dấu gạch, thông báo kết nối lỗi; không hiện số dư USDC của Surfpool. Sau đó restore fetch và tải lại từ RPC thật.
- Chuyển mạng giữ Swap/Activity. Mainnet ghi Read only; Base disabled. Search và ESC/focus restoration đã kiểm tra trên menu.
- Viewport400×850,375×667 và667×375, reduced motion. Đã sửa logo bị flex kéo rộng và min-height preview làm footer vượt chiều cao landscape. Kiểm tra cuối không tràn ngang, footer nằm trong viewport; menu ngắn có thể cuộn.
- Luồng chuyển1 USDC có paymaster chạy trong workspace chung, ví0 SOL; khi chờ fee review, network/tab đều disabled, sau confirmed mở lại. Signature và raw transaction nằm trong surfpool-ui-regression.json.
- Đã sửa countdown fee review dùng thời gian hiện tại ngay frame đầu; raw UI check ban đầu giữ lại số đếm cũ trước sửa.

Giao dịch Surfpool RPC18999:

`5RZvaGBaeDkH5hCU4TUJ8wiQxhLnjUtJGabamhwFBNpQKvyogYxnLtopDDv8DcmJRS3QPwcU82ydxjMAVjz1oSYr`

Native SOL sau giao dịch:0; phí token1500 base units USDC. Đây là transaction local, không có explorer public.

## Phạm vi kiểm thử

Không gửi hoặc faucet thật trên public Devnet/Testnet/Mainnet trong lượt này. Native builder/vault/network-guard được unit/integration test; kiểm thử UI dùng browser preview với cùng App shell, không thao tác unlock popup extension thật. Bundle extension đã build; cần reload extension để chạy mã mới. Backend Earn/Swap/Paymaster chưa được triển khai sang Devnet, nên không thể coi việc UI giống nhau là đã có parity DeFi giữa hai môi trường.

Bunny-bot/API local được giữ nguyên; không reset Surfpool, ví hoặc dữ liệu đang có. Không đưa private key/mật khẩu vào báo cáo.
