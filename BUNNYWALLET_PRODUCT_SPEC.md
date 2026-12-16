# BunnyWallet — Đặc tả chức năng để duyệt

**Cập nhật** 16/12/2026, giờ Việt Nam<br>
**Phạm vi duyệt** Website theo sự kiện, danh mục prediction market, Smart Wallet, lending USDC, Native Basket và vai trò của ví trình duyệt.<br>
**Trạng thái tài liệu** Bản trình duyệt sản phẩm. Các hạng mục ghi **Dự kiến** cần được duyệt trước khi triển khai.

Tài liệu này tập trung vào người dùng làm gì, tiền đi đâu và tính năng đang ở giai đoạn nào. Phần dữ liệu, huấn luyện và kiểm định chi tiết có trong roadmap mô hình. [README website](README.md) · [Roadmap mô hình và vault](../output/senthos-reproduction/BUNNYWALLET_MODEL_ROADMAP.md)

## Bản thiết kế website theo sự kiện

Discover tổng hợp tin từ nhiều nhà xuất bản. Chọn tiêu đề để mở bài gốc hoặc **Related markets** để tìm sự kiện và hợp đồng Kalshi liên quan. Bảng tin chỉ lấy bài từ các nguồn RSS đã cấu hình. Portfolio quản lý kịch bản, giao dịch mô phỏng, Smart Wallet và lending Kamino.

| Màn hình | Luồng chính đã có | Nguồn và trạng thái |
|---|---|---|
| **Discover** | Lướt tin mới, lọc theo chủ đề và nguồn, theo dõi nhà xuất bản và lưu bài. | Tin từ RSS. Bài đã lưu và nguồn theo dõi nằm trong trình duyệt. |
| **Kèo từ bài báo** | Mở bài để xem các kèo đang mở, lý do liên quan, thời điểm đóng và giá chào YES/NO. Chọn phía, số hợp đồng và xác nhận giao dịch paper. | Tra danh sách Kalshi giới hạn. Bản dev:discover dùng Granite và FAISS cho bài công khai. Bản độc lập lọc bằng từ khóa, xếp lại bằng Anthropic nếu đã cấu hình. Kết quả mô hình chỉ được dùng ticker có trong tập ứng viên. |
| **Trang sự kiện** | Xem nguồn tham chiếu, thêm link, mở điều kiện hợp đồng mẫu, tra Markets, ghi xác suất và ghi chú. | Link do người dùng lưu mở đến nguồn gốc. Câu hỏi và báo giá minh họa có nhãn riêng. Markets dùng API Kalshi của website. |
| **Rổ thử theo sự kiện** | Đổi ngân sách, đặt kết quả YES/NO từng hợp đồng, xem giá trị và lưu kịch bản vào Portfolio. | Số hợp đồng nguyên tính từ báo giá mẫu và tỷ trọng. Giá trị theo kịch bản gồm khoản chi trả mẫu và tiền chưa dùng. Kịch bản đã lưu là bản xem trước. |
| **Portfolio** | Xem P&L, mở Basket Studio, xem kịch bản sự kiện, dùng Smart Wallet và chạy chu kỳ paper. | Basket Studio dùng dữ liệu Kalshi. Smart Wallet dùng Devnet. Theo dõi paper tách khỏi giao dịch của ví. |
| **Kamino Lending trong Portfolio** | Xem lãi hiện tại, giữ lại số dư dự phòng, gửi/rút và tra biên nhận. | Gửi USDC mới vào Kamino Earn qua ví ngoài Mainnet. Vị thế Jupiter có sẵn vẫn có luồng rút. |

**Luồng kiểm tra sản phẩm.** Mở một bài báo, kiểm tra các hợp đồng khớp, chọn YES hoặc NO và đặt lệnh paper. Portfolio trừ tiền mô phỏng và ghi vị thế theo giá vào. Từ bài báo, người dùng cũng có thể mở Portfolio Builder, đặt ngân sách, kỳ hạn và mức lỗ theo kịch bản. Builder tính phương án bằng các quy tắc hiện có và có tùy chọn giải thích bằng Claude khi được cấu hình.

**Mốc tiếp theo.** Mua hợp đồng thật qua Kalshi là một luồng thực thi riêng. Vị thế paper từ bảng tin hiện được ghi ở giá vào. Đồng bộ kết quả và tất toán những vị thế này thuộc bước tiếp theo.

## 1. Sản phẩm và vai trò

BunnyWallet lấy **Smart Wallet của từng người dùng làm tài khoản vốn chính**. Người dùng tạo Smart Wallet và nạp USDC vào đó, sau đó chọn rổ Kalshi đã được đội vận hành duyệt và nhập số vốn muốn đầu tư. Phần USDC nhàn rỗi được tự động đưa vào các giao thức lending trong phạm vi đã cấp quyền. Khi người dùng xác nhận khoản đầu tư, hệ thống chuyển đúng phần vốn cần dùng từ Smart Wallet sang vault của rổ. Trải nghiệm nạp vào một tài khoản vốn rồi mới chọn sản phẩm là phần tham chiếu UX từ Hyperliquid.

| Vai trò | Quyết định hoặc thao tác |
|---|---|
| **Người dùng** | Kết nối ví ngoài, tạo và nạp USDC vào Smart Wallet, cấp quyền lending tự động theo phạm vi đã công bố, chọn rổ và xác nhận số vốn muốn dùng. Xem số dư có thể dùng ngay, vốn đang lending, lãi lending và phần đã phân bổ vào rổ. |
| **Hệ thống đề xuất** | Lấy dữ liệu Kalshi, chọn 3–5 hợp đồng tham chiếu, đề xuất phía YES/NO và tỷ trọng, hiển thị các cặp phụ thuộc và độ phủ dữ liệu. |
| **Đội vận hành** | Đặt phạm vi thị trường, duyệt rổ và quản lý danh sách giao thức lending được phép. Quyền phát hành rổ và xác nhận kết quả thuộc luồng Native Basket dự kiến. |
| **Bộ điều phối vốn** | Theo dõi số dư nhàn rỗi, chọn đường lending, rút số vốn cần thiết cho yêu cầu đã xác nhận và đối soát các chuyển động giữa Smart Wallet, lender và vault. |

## 2. Bản đồ chức năng hiện tại

| Khu vực | Người dùng có thể làm gì | Chế độ hiện tại |
|---|---|---|
| **Discover** | Tìm tin, theo dõi nguồn, đọc bài gốc và tra thị trường liên quan. | 19 luồng RSS, kiểm tra mỗi 5 phút khi tab đang hiển thị. |
| **Dashboard** | Xem trạng thái ví, Managed Vault, chiến lược, vị thế trực tiếp, P&L và Model Lab. | Gộp các khu vực có chế độ dữ liệu riêng. |
| **Markets — danh sách** | Xem thị trường Kalshi đang mở, giá chào bán YES/NO, ticker và thời điểm đóng. Tìm trên danh sách đã tải và làm mới. | Dữ liệu thị trường thật, chỉ đọc. |
| **Dependence Review** | Chọn 2–5 thị trường hoặc mở một chiến lược mẫu để xem cặp có yếu tố chung và tỷ trọng được gợi ý. | Heuristic metadata. |
| **Propose a basket** | Tự tạo bản nháp 3–5 vị thế YES/NO, xem tỷ trọng và tương quan từng cặp, tải JSON. | Dữ liệu Kalshi thật và thuật toán chọn rổ. Kết quả là bản nháp. |
| **Strategies và Direct positions** | Lọc chiến lược, phân bổ vốn, xem giá trị, chọn kịch bản và tất toán kỳ. | Sổ cái mô phỏng trên trình duyệt. |
| **Portfolio Builder** | Nhập ngân sách, mức lỗ mô phỏng chấp nhận được, mục tiêu và kỳ hạn. Xem rồi xác nhận phương án phân bổ. | Các chiến lược mô phỏng. Giải thích bằng Claude có cấu hình riêng. |
| **Managed Vault** | Xem trước từ số dư Devnet hoặc chạy đầy đủ một chu kỳ bằng Paper wallet. | Xem trước trên Devnet và chu kỳ mô phỏng. |
| **Smart Wallet** | Tạo, nạp và rút USDC thử nghiệm với ví ngoài đã kết nối. | Giao dịch trên Solana Devnet. |
| **Kamino Lending trực tiếp** | Xem lãi Kamino, đề xuất gửi USDC nhàn rỗi, xem khoản gửi và yêu cầu rút qua ví ngoài. | Tích hợp Solana Mainnet cho ví người dùng, phụ thuộc báo giá và giao thức. |
| **Lending tự động từ Smart Wallet** | Tự gửi USDC nhàn rỗi sau khi nạp, rút phần cần dùng khi người dùng chọn rổ hoặc yêu cầu rút tiền. | **Dự kiến** là phần chính của luồng Smart Wallet. |
| **P&L History** | Xem lãi/lỗ theo ngày và lũy kế trong 7, 30 hoặc 90 ngày. | Kết quả đã ghi nhận trong sổ cái mô phỏng hoặc dữ liệu minh họa có nhãn. |
| **Model Lab** | Thử hai mô hình Senthos đã xuất bằng vector 20 cột, xem điểm phân loại và độ lớn tương quan. | Công cụ nghiên cứu, cần file model đã xác minh. |
| **Phát hành Native Basket** | Duyệt rổ, phát hành phiên bản, nạp USDC nhận token và quy đổi khi có kết quả. | **Dự kiến** theo cơ chế Senthos. |

## 3. Markets và hệ thống tự đề xuất rổ

### 3.1. Xem và đánh giá cặp đã chọn

1. Mở **Markets** từ menu chính. Website đọc danh sách Kalshi qua API server, hiển thị câu hỏi, ticker, giờ đóng và giá chào bán khi có dữ liệu.
2. Dùng ô tìm theo câu hỏi hoặc ticker trên các market đã tải. Nút làm mới lấy lại danh sách.
3. Chọn **2–5 market** để mở **Dependence Review**. Heuristic xem mức giống nhau trong câu hỏi, nhóm event và yếu tố chung khi có. Kết quả hiển thị lý do quan hệ và tỷ trọng tham khảo.
4. Các chiến lược mẫu dùng cùng cơ chế giải thích từ metadata. Điểm heuristic cần được đọc như mức sàng lọc. [Màn Markets](components/dialogs.tsx) · [API Markets](app/api/markets/route.ts) · [Dependence Review](lib/dependence.ts)

### 3.2. Tự tạo rổ đề xuất

1. Trong **Markets → Propose a basket**, chọn **3, 4 hoặc 5 vị thế** và cửa sổ market đóng trong **7, 30 hoặc 45 ngày**. Có thể nhập Kalshi series ticker để thu hẹp nhóm ứng viên.
2. Server lấy market nhị phân đang mở, loại market sắp đóng trong kỳ dự báo và dùng các phía YES/NO có báo giá mua. Từ nến khớp cuối giờ, hệ thống dựng lịch sử **72 giờ** và yêu cầu mỗi cặp có ít nhất **24 biến động giờ quan sát chung**. Giờ thiếu được giữ là khoảng trống.
3. Bộ chọn dùng tương quan có dấu co về 0. Sau khi xét phía YES/NO, thuật toán tìm rổ có **phương sai giá trị tham chiếu thấp** trong tập ứng viên đã lấy. Rổ giữ tối đa một leg mỗi event. Tỷ trọng mỗi leg từ **10–50%**, tổng bằng **100%**.
4. Kết quả gồm ticker, phía, tỷ trọng, mốc dữ liệu, số market đủ điều kiện, tương quan và số giờ trùng cho từng cặp. **Download draft** xuất JSON để người quản lý xem và chuyển sang bước duyệt.
5. Khi thiếu market hoặc thiếu giờ chung, hệ thống báo lý do. Người dùng có thể thay số leg, cửa sổ hoặc series rồi tạo lại. [Giao diện đề xuất](components/basket-proposal.tsx) · [API đề xuất](app/api/basket-proposal/route.ts) · [Thuật toán chọn rổ](lib/basket-proposal.ts)

**Cách đọc hai mốc thời gian.** Cửa sổ đóng 7/30/45 ngày lọc hợp đồng phù hợp. Horizon 48 giờ dùng để chấm mục tiêu biến động trong benchmark. Mức tương quan hỗ trợ sàng lọc và phân bổ rổ. Payout của token Native Basket dùng trọng số đã phát hành và kết quả chính thức của từng leg.

### 3.3. Model và dữ liệu đang ở đâu

- Đã xử lý **355,85 triệu dòng giao dịch** từ Kalshi và Polymarket thành nến giờ, rồi tạo **1.576.558 mẫu cặp có nhãn**. Nhãn chính là tương quan thực tế của biến động giá trong 48 giờ sau cutoff.
- Website đang chấm và chọn rổ bằng **baseline tương quan lịch sử**. LightGBM đã được train và kiểm định offline.
- Trên Kalshi tháng 01/2026, LightGBM cải thiện RMSE từng cặp từ **0,2416 còn 0,2121**. Rổ nó chọn có biến động thực tế cao hơn baseline trong phép replay đó. Trên mẫu ngoài giai đoạn train của quý III/2026, RMSE cải thiện từ **0,2801 còn 0,2221**. Kết quả cấp rổ phụ thuộc cỡ rổ và chỉ có **3–5 mốc đủ giờ chung mỗi cỡ**.
- Mốc nghiên cứu sau khi duyệt phạm vi là so baseline, LightGBM chỉ train Kalshi và LightGBM thêm Polymarket trên cùng tập Kalshi. Khi gộp hai sàn, cần xử lý sự kiện trùng qua giữa train và test. [Tổng hợp dữ liệu](../output/senthos-reproduction/bulk/dataset-summary.json) · [Replay tháng Một](../output/senthos-reproduction/basket-proposal-replay.json) · [Replay quý III](../output/senthos-reproduction/kalshi-holdout-2026-q3/evaluation.json)

## 4. Chiến lược, phân bổ và danh mục mô phỏng

### 4.1. Chiến lược có sẵn

Dashboard có **Macro Signals** (30 ngày mô phỏng) và **Technology Calendar** (45 ngày mô phỏng). Có thể lọc All, Macro hoặc Technology. Khi mở một chiến lược, người dùng xem luận điểm, thành phần, phía YES/NO, tỷ trọng, điều kiện của từng sản phẩm và payout theo kịch bản.

| Sản phẩm mô phỏng | Cách tính và mục đích |
|---|---|
| **Basket** | Phân trực tiếp theo tỷ trọng vị thế mẫu. Mô phỏng mua số lượng hợp đồng nguyên và giữ phần vốn dư dưới dạng tiền mặt. |
| **Senior** | Nhận vốn trước trong thứ tự hoàn vốn của pool. Lợi nhuận minh họa có trần 3% trên phần vốn của tầng. |
| **Mezzanine** | Nhận vốn sau Senior và trước Junior. Lợi nhuận minh họa có trần 8% trên phần vốn của tầng. |
| **Junior** | Nhận vốn sau cùng, chịu lỗ trước nếu pool thiếu vốn và nhận phần lợi nhuận còn lại sau các tầng trên. |
| **Earn Note** | Giữ riêng gốc mô phỏng và chỉ dùng phần lãi mô hình để mua vị thế. Demo tính lãi theo giả định APY 5% trong 30 ngày. |

Pool tranches mẫu là **5.000 USD mô phỏng** theo cơ cấu vốn **60% Senior, 25% Mezzanine, 15% Junior**. Người dùng nhập số vốn, xem khoản phân bổ ước tính rồi xác nhận để ghi vào ledger. Mức tối thiểu demo là 25 USD. Sổ cái kiểm tra số dư, sức chứa tầng, kỳ hiện tại và mã thao tác để hạn chế ghi trùng. [Chiến lược và sổ cái](lib/strategies.ts) · [Quy tắc sản phẩm](lib/products.ts) · [Màn xem payout](components/risk-products.tsx)

### 4.2. Build a portfolio

- Đầu vào gồm **ngân sách mô phỏng**, **mức lỗ tối đa trong kịch bản** theo %, kỳ hạn tối đa **30/45/60/75/90 ngày** và mục tiêu **Balanced**, **Limit downside** hoặc **Prioritize modeled upside**.
- Bộ tính phân vốn giữa kỳ và sản phẩm đang khả dụng, xét mức tối thiểu và sức chứa từng tầng, giới hạn **60% ngân sách trên mỗi chiến lược** và có thể giữ tiền mặt. Màn preview hiển thị tỷ trọng, số tiền, giá trị theo kịch bản và mức lỗ mô phỏng.
- Khi xác nhận, website tính lại theo sổ cái hiện tại rồi ghi cả phương án vào paper ledger. **Explain with Claude** là tùy chọn giải thích phương án khi cấu hình server có sẵn. Input giải thích gồm nhóm phân bổ, tỷ trọng, mục tiêu, kỳ hạn và mức lỗ kịch bản. [Bộ phân bổ](lib/composer.ts) · [Giao diện Portfolio Builder](components/portfolio-builder.tsx) · [API giải thích](app/api/explain-portfolio/route.ts)

### 4.3. Direct positions và P&L History

- **Direct positions** nhóm vị thế theo chiến lược, kỳ và loại sản phẩm. Người dùng xem vốn đã phân bổ, giá trị mô hình khi còn mở và số tiền mô phỏng nhận lúc tất toán. Chọn kịch bản đã định nghĩa để tất toán kỳ mẫu. Một kỳ đã tất toán có thể lưu lịch sử và mở kỳ mô phỏng tiếp theo.
- **P&L History** cộng lãi/lỗ đã ghi nhận từ tất toán Direct positions và Managed Vault theo ngày **GMT+7**. Có chế độ theo ngày và lũy kế, phạm vi **7D/30D/90D**, chi tiết từng ngày, tổng kỳ và bảng số liệu. Giá trị ước tính của vị thế đang mở được xem trong phần vị thế.
- Khi chưa có bản ghi tất toán có ngày, biểu đồ có nhãn **Sample data** và dùng dữ liệu minh họa. Giao dịch mô phỏng được lưu trong trình duyệt và giữ lại khi tải lại trên cùng hồ sơ trình duyệt. [Dashboard và Direct positions](components/website.tsx) · [Biểu đồ P&L](components/pnl-history.tsx) · [Cách tổng hợp P&L](lib/pnl-history.ts)

## 5. Managed Vault, Smart Wallet và Lending

**Bunny Vault tại /vault** là pool USDC dùng chung cho lệnh YES/NO có đòn bẩy. [Chương trình Anchor](../bunny-vault/README.md) đã được thử trên validator cục bộ và triển khai lên Solana Devnet. Phí vay 1% trả trước phân bổ theo cổ phần. Khi giá trị vị thế còn tối đa 115% nợ, keeper có thể thanh lý theo giá oracle mới trong 30 giây. Escrow trả gốc pool trước. Website local đã cấu hình pool USDC Devnet. Kiểm thử thanh lý dùng pool thử riêng. Lệnh paper vẫn tách riêng. Các mô hình Managed Vault và lending bên ngoài bên dưới là luồng khác.

**Health Factor trên Bunny Vault.** Mỗi vị thế vay có ký quỹ riêng. Giá trị vị thế bằng mệnh giá nhân giá oracle của phía nắm giữ (NO bằng 1 trừ YES). Health Factor bằng giá trị vị thế chia cho 1,15 lần nợ gốc. LTV bằng nợ gốc chia cho giá trị vị thế. Phí vay 1% đã thu khi mở nên không cộng lại vào nợ. Khi HF ≤ 1, tương đương LTV ≥ 100/115, keeper có thể thanh lý nếu thị trường còn mở và giá oracle hợp lệ. Dùng số nguyên trước khi làm tròn. Giá phải sau lúc mở vị thế, không ở tương lai và tối đa 30 giây tuổi. Khi không có giá hợp lệ, giao diện báo thiếu dữ liệu. Tiền gửi LP thuần túy không có HF. Trình mô phỏng trên /vault độc lập với lệnh Devnet và paper. [Hàm tính trên web](lib/vault-health.ts) · [Kiểm thử Devnet](../bunny-vault/tests/devnet.cjs)

**Đặt lệnh Kalshi Demo từ Vault chung trên Devnet.** Người dùng kết nối ví và nạp USDC Devnet vào pool chung. Mỗi lệnh thử dùng 0,01 USDC cố định từ phần khả dụng của ví, độc lập với quy mô danh nghĩa trên Kalshi Demo. tUSD và số dư ví ngoài không được tính. Ví ký một giao dịch gộp rút từ Vault và chuyển tới tài khoản SPL tạm giữ riêng. API xác nhận giao dịch và ràng buộc với lệnh cùng mã khóa Demo trước khi gửi một lần. Nếu lệnh bị từ chối rõ ràng, không khớp hoặc chưa gửi, người dùng ký hoàn lại trong Vault. Lệnh khớp hoặc chưa xác định kết quả chờ thị trường finalized. Khi hoàn, USDC về phần thanh khoản của ví trong Vault và tiền thuê tài khoản về ví ngoài. Phí mạng do người dùng trả.

Đây là mô phỏng. Kalshi Demo vẫn dùng số dư Demo và ghi nhận P&L riêng. Máy chủ local quản lý khóa tạm giữ và trạng thái tại `~/.config/bunnywallet/kalshi-devnet.sqlite`. Không xóa tệp khi còn lệnh. Chưa phù hợp chạy nhiều máy chủ hay sử dụng tiền thật. Bài kiểm thử `node tests/demo-hold.cjs` trong bunny-vault dùng RPC Devnet, website local và phản hồi Kalshi giả lập.

### 5.1. Managed Vault trên website

Managed Vault hiện có hai cách xem:

1. **Xem trước từ Smart Wallet Devnet.** Khi ví Devnet đã khởi tạo, người dùng nhập ngân sách theo số dư. Màn hình hiển thị phần dự kiến vào Prediction Vault và phần USDC còn lại có thể đi lending. Khi có đường đi phù hợp, giao diện hiển thị tên giao thức tham chiếu từ lãi cơ sở Mainnet. Thao tác ở đây là xem trước phân bổ.
2. **Chạy chu kỳ mô phỏng.** Mở **Paper trading controls**, nạp thử vào Paper wallet, chuyển ngân sách vào vault, chọn mục tiêu và kỳ hạn **Short 30**, **Medium 60** hoặc **Long 90 ngày mô hình**. Xem preview, bắt đầu chu kỳ, chọn kịch bản và tất toán. Vốn của chu kỳ đang mở được giữ theo sổ cái. Người dùng rút phần số dư thanh khoản về Paper wallet. Biên nhận ghi tiền thu từ phần dự đoán, phần vốn dư và lãi/lỗ của chu kỳ.

| Mục tiêu demo | Điểm rủi ro | Trần vốn vào phần prediction | Senior / Mezzanine / Junior trong phần prediction |
|---|---:|---:|---:|
| Income | 15/100 | 10% | 100% / 0% / 0% |
| Balanced | 50/100 | 25% | 60% / 40% / 0% |
| Speculation | 85/100 | 50% | 15% / 30% / 55% |

Các tỷ lệ là cấu hình mô phỏng. Vault paper chọn chiến lược mẫu theo kỳ hạn và sức chứa. Phần vốn dư được hoàn lại theo ledger. Lãi lending trong quote paper hiện bằng 0. [Managed Vault](components/managed-vault.tsx) · [Vòng đời và cấu hình vault](lib/vault.ts)

### 5.2. Smart Wallet Devnet

- Kết nối ví Solana tương thích Wallet Standard để dò Smart Wallet theo địa chỉ ví ngoài.
- Tạo Smart Wallet, nạp Devnet USDC theo số tiền nhập và rút về địa chỉ ví ngoài. Website chuẩn bị giao dịch và gửi sang ví để người dùng xem xét, ký, phát giao dịch.
- Hiển thị địa chỉ Smart Wallet, số dư và trạng thái xác nhận trên Devnet. Dữ liệu Devnet phục vụ xem trước kế hoạch Vault. [Màn Smart Wallet](components/smart-wallet.tsx) · [API Devnet](app/api/smart-wallet/route.ts)

### 5.3. Lending Mainnet trực tiếp từ ví

1. Mở **Portfolio → Kamino**, xem lãi hiện tại của Kamino Earn Steakhouse USDC và kết nối ví Mainnet.
2. Đặt số USDC giữ trong ví. Hệ thống tính phần rảnh theo báo giá Kamino và kiểm tra lại ở thời điểm chuẩn bị giao dịch.
3. Xác nhận trong ví và theo dõi biên nhận. Khoản Kamino giữ cổ phần trong ví có thể quy đổi toàn bộ. Khoản đã stake được xử lý qua Kamino. Vị thế Jupiter có sẵn chỉ hiển thị khi có số dư và tiếp tục hỗ trợ rút.
4. Các liên kết cũ đến trang Lending chuyển đến mục Kamino trong Portfolio.

Số dư Mainnet, Smart Wallet Devnet và Paper wallet thuộc ba chế độ riêng. [Giao diện Lending](components/live-lending.tsx) · [API Mainnet](app/api/lending/route.ts)

### 5.4. Luồng mục tiêu từ Smart Wallet đến lending và Native Basket

**Trải nghiệm chính** là nạp vốn vào Smart Wallet trước, rồi quyết định dùng bao nhiêu vốn cho mỗi rổ. Cùng một màn hình hiển thị số dư thanh khoản, số vốn đang sinh lãi và phần vốn đã phân bổ.

~~~mermaid
flowchart TD
    A["Tạo Smart Wallet và nạp USDC"] --> B["Số dư Smart Wallet"]
    B --> C["USDC nhàn rỗi đủ điều kiện"]
    C --> D["Lending theo chính sách đã cấp quyền"]
    B --> E["Người dùng chọn rổ và số vốn"]
    E --> F{"USDC thanh khoản đủ?"}
    F -->|"Đủ"| H["Chuyển vốn sang vault và nhận token rổ"]
    F -->|"Thiếu"| I["Rút phần thiếu từ lending"]
    D -.-> I
    I --> G["Đối soát USDC về Smart Wallet"]
    G --> H
    H -->|"Quy đổi token sau khi có kết quả"| B
~~~

1. **Tạo Smart Wallet và nạp vốn.** Người dùng kết nối ví ngoài, tạo Smart Wallet của mình và nạp USDC vào địa chỉ được hiển thị. Sau khi blockchain xác nhận, ứng dụng cập nhật số dư. Smart Wallet là nơi người dùng nạp và nhận lại tiền trong luồng đầu tư.
2. **Tự sinh lời trên vốn chưa dùng.** Với chính sách tự động đã được người dùng cho phép, bộ điều phối giữ phần dự phòng thanh khoản đã chọn và đưa phần USDC còn nhàn rỗi vào một hoặc nhiều giao thức được hỗ trợ. Rà soát lại đường đi khi có tiền mới, khi khoản rút hoặc khoản đầu tư hoàn tất và theo nhịp đánh giá định kỳ.
3. **Chọn rổ khi cần đầu tư.** Người dùng chọn Native Basket đã phát hành và nhập số vốn. Màn xác nhận hiển thị số USDC có sẵn, phần cần rút từ lending nếu có, phí dự kiến và số token rổ dự kiến nhận.
4. **Giải phóng đúng số vốn cần dùng.** Sau khi xác nhận, hệ thống giữ chỗ số vốn của yêu cầu. Dùng USDC thanh khoản trước và rút phần còn thiếu từ giao thức lending đã chọn. Đối soát USDC về Smart Wallet trước khi chuyển vào vault. Nếu giao thức chỉ cho rút một phần hoặc dữ liệu giá phát hành thay đổi ngoài phạm vi đã xác nhận, giữ yêu cầu ở trạng thái tương ứng và cho người dùng xem lại. Phần vốn chưa cần dùng tiếp tục theo chính sách lending đã chọn.
5. **Nhận tiền và đưa vốn trở lại luồng nhàn rỗi.** Khi người dùng quy đổi token rổ sau khi có kết quả, vault chuyển USDC trả về Smart Wallet. Sau khi đối soát, phần vốn chưa có lệnh khác được đưa lại vào lending nếu chế độ tự động đang bật. Khi người dùng rút về ví ngoài, dùng cùng quy tắc thanh khoản và rút phần cần thiết từ lending.

#### Cách chọn và tối ưu đường lending

| Hạng mục | Cách xử lý đề xuất |
|---|---|
| **Giao thức ứng viên** | Dùng Kamino làm giao thức mục tiêu. Xác minh khả năng nạp và rút bằng quyền của Smart Wallet trước khi bật tự động. |
| **Chọn đường đi cho vốn mới** | So lợi suất ròng ước tính theo số vốn và thời gian giữ dự kiến. Xét lãi cơ sở, phí thực thi, mức tối thiểu, thanh khoản rút và giới hạn phơi nhiễm đã duyệt. Giữ USDC thanh khoản nếu chưa có đường phù hợp. |
| **Chuyển vị thế lending giữa các giao thức** | Chỉ đề xuất hoặc thực hiện theo phạm vi đã cấp quyền, khi lợi ích ròng dự kiến đủ bù phí và ma sát của cả hai giao dịch. Khóa tham số chuyển và nhịp đánh giá để tránh chuyển liên tục khi lãi suất dao động nhẹ. |
| **Quyền tự động** | Người dùng xác nhận phạm vi tự động ở bước thiết lập. Bộ điều phối thực hiện các thao tác lending được phép trong phạm vi đó. Chuyển vốn vào rổ gắn với yêu cầu đã xác nhận. Người dùng có thể tạm dừng tự động và xem hoặc yêu cầu rút các vị thế hiện tại. |
| **Theo dõi giao dịch** | Mỗi yêu cầu giữ vốn, rút lending và chuyển sang vault có mã riêng. Xác minh giao dịch đã hoàn tất trước khi ghi có hoặc gửi bước tiếp. Khi một bước chậm, màn hình hiển thị trạng thái chờ và số vốn liên quan. |

#### Số dư và lãi hiển thị

| Khoản hiển thị | Ý nghĩa |
|---|---|
| **Dùng ngay** | USDC thanh khoản trong Smart Wallet sau khi trừ các khoản đang giữ chỗ. |
| **Đang lending** | Giá trị USDC ước tính từ cổ phần hoặc khoản gửi tại từng giao thức, kèm lãi hiện tại và thời điểm cập nhật. Báo riêng số có thể rút nếu giao thức cung cấp. |
| **Đang chuyển** | Khoản đang giữ chỗ, chờ rút giao thức, chờ giao dịch hoặc chờ đối soát. Mỗi khoản được ghi nhận một lần ở trạng thái hiện tại. |
| **Trong rổ** | Token Native Basket và giá trị tham chiếu của phần đã phân bổ. USDC đã chuyển vào vault dùng làm dự trữ chi trả cho rổ. |
| **Lãi lending và kết quả rổ** | Tách lãi đã ghi nhận từ lender, lãi lending ước tính và lãi/lỗ của từng rổ. Lãi lending thuộc phần vốn trong Smart Wallet của người dùng. |

**Ví dụ minh họa.** Người dùng nạp 1.000 USDC và hệ thống giữ 100 USDC thanh khoản, đưa 900 USDC đi lending. Khi người dùng xác nhận đầu tư 300 USDC vào một rổ, hệ thống dùng 100 USDC thanh khoản và rút thêm 200 USDC từ lending. Sau khi ghi nhận chuyển vốn, 700 USDC còn lại tiếp tục ở lender, trước phí và lãi. Khi người dùng quy đổi token rổ, khoản USDC nhận được trở về Smart Wallet để rút, chọn rổ khác hoặc tiếp tục sinh lời theo chính sách.

**Trạng thái triển khai.** Website hiện có Smart Wallet trên Devnet, Lending từ ví ngoài trên Mainnet và luồng Paper Vault riêng. Nối Smart Wallet Mainnet với quy trình tự động nạp/rút lending, giữ chỗ và chuyển vốn sang Native Basket là phần thiết kế cần duyệt và kiểm thử. [API Smart Wallet Devnet](app/api/smart-wallet/route.ts) · [API Lending từ ví ngoài](app/api/lending/route.ts)

### 5.5. Ký quỹ cho vị thế prediction market

**Hiện có trên Paper wallet.** Từ feed, chọn một thị trường có giá chào bán, chọn YES hoặc NO và nhập số hợp đồng. Mức mặc định 1× dùng tiền mặt. Với 2× hoặc 3×, số lượng hợp đồng giữ nguyên, phần ký quỹ bằng giá trị lệnh chia cho hệ số và làm tròn lên đến cent. Khoản vay mô phỏng bù phần còn lại. Chỉ tiền ký quỹ bị trừ khỏi số dư Paper. Các lệnh cũ được tính là 1×.

Trong Portfolio, chọn kết quả giả lập YES hoặc NO để tất toán mọi lệnh đang mở cùng mã thị trường. Ví dụ, 100 hợp đồng YES giá 0,60 USD ở 3× cần 20 USD ký quỹ và 40 USD vay. Nếu YES thắng, người dùng nhận 60 USD sau trả nợ, lãi 40 USD. Nếu NO thắng, người dùng mất 20 USD và bên cho vay giả lập chịu thiếu hụt 40 USD. Mô hình bỏ qua lãi vay, phí và thanh lý. Kết quả hiện ở từng vị thế trong Portfolio, chưa gộp vào P&L History. [Lệnh Paper](components/post-markets.tsx) · [Sổ ký quỹ](lib/paper-margin.ts)

**Luồng đề xuất cho Smart Wallet.** Vault tiền gửi giữ riêng phần thanh khoản và cổ phần lending của từng người dùng. Sau khi người dùng bật tự động, vault gửi phần nhàn rỗi vượt mức dự phòng vào lending. Khi mở lệnh, giữ chỗ phần ký quỹ, dùng tiền mặt trước và rút phần thiếu từ lending. Chỉ mở vị thế khi nhận đủ tiền, kiểm tra lại giá và khóa ký quỹ tách biệt. Phần vốn còn lại tiếp tục sinh lãi. Sau tất toán, trả nợ và lãi vay trước khi hoàn phần còn lại về vault. Khi rút tiền về ví ngoài, loại trừ vốn đã khóa hoặc đang giữ chỗ.

Trước khi dùng tiền thật cần xác định nguồn vay, quyền lưu ký hợp đồng YES/NO, giá tham chiếu, giới hạn vay, điều kiện thanh lý, nguồn xác nhận kết quả và bên chịu nợ xấu khi giá nhảy về 0. Không dùng tiền gửi nhàn rỗi của người khác để bù lỗ. Contract hiện chưa triển khai quy trình này.

## 6. Native Basket theo Senthos — thiết kế dự kiến

Đây là luồng sản phẩm cần duyệt cho mốc phát hành thật. Phần đã có là **tự đề xuất và xuất bản nháp**. Mô-đun duyệt, phát hành, mint và quy đổi token là mốc triển khai riêng.

| Bước | Hành vi dự kiến | Thông tin người dùng hoặc đội vận hành thấy |
|---|---|---|
| **Đề xuất** | Bộ chọn dựa trên tương quan tạo rổ tham chiếu Kalshi, gồm 3–5 ticker, phía YES/NO và tỷ trọng. | Tập ứng viên, mốc dữ liệu, coverage, phương pháp chấm và lý do chọn. |
| **Duyệt và phát hành** | Đội vận hành kiểm tra định danh, điều khoản, trọng số, giá phát hành, phí và điều kiện chi trả, rồi khóa phiên bản rổ. | Rổ và phiên bản đã duyệt, ngày mở/đóng, điều khoản và bảng tỷ trọng. |
| **Đầu tư từ Smart Wallet** | Người dùng chọn rổ đã phát hành và xác nhận số vốn. Hệ thống dùng USDC thanh khoản hoặc rút phần thiếu từ lender, rồi chuyển vốn từ Smart Wallet sang vault. Vault giữ USDC để chi trả và phát hành token dựa trên vốn sau phí cùng giá phát hành. | Số dư dùng ngay, phần cần rút lending, vốn chuyển, phí, giá phát hành, số token nhận và xác nhận giao dịch. |
| **Theo dõi** | Liên kết mỗi token với rổ tham chiếu và điều khoản đã khóa. Theo dõi giá tham chiếu và tiến độ có kết quả của từng leg. | Tách số người dùng đã nạp, giá trị tham chiếu ước tính và quyền nhận tiền đã xác định. |
| **Chốt kết quả** | Dùng kết quả chính thức để xác định thắng/thua theo phía của từng leg. Khi mọi leg đã có kết quả hợp lệ, khóa mức chi trả trên mỗi token. | Trạng thái từng leg, nguồn kết quả và tỷ trọng thắng cộng dồn. |
| **Quy đổi token** | Tính khoản trả dựa trên số token và tổng tỷ trọng các leg thắng. Kiểm tra dự trữ, ghi nhận quy đổi và trả USDC về Smart Wallet. | USDC được nhận, lượng token quy đổi và biên nhận để đối soát. |

**Ví dụ cơ chế chi trả.** Với tỷ trọng thắng cộng lại **70%**, mỗi token rổ trả **0,70 USDC**, trước các khoản phí quy đổi nếu có trong điều khoản. Nếu giá phát hành dưới 1 USDC, số token phát hành có thể lớn hơn số USDC nạp ròng. Cấu hình phát hành cần xác định nguồn dự trữ cho kịch bản mức chi trả tối đa và kiểm thử ngay từ lúc phát hành.

Trong thiết kế này, các hợp đồng Kalshi là **tham chiếu** của quyền nhận tiền. USDC nằm trong vault để chi trả. Mô hình tương quan hỗ trợ chọn rổ. Khoản trả dựa trên kết quả chính thức và trọng số đã khóa. [Roadmap Native Basket](../output/senthos-reproduction/BUNNYWALLET_MODEL_ROADMAP.md) · [Mã nạp tiền tham chiếu Senthos](https://github.com/LuKresXD/SCBC-Hackathon-2026/blob/8d0f3210b9b4152a7575323081273cf0ad425442/programs/traxis_vault/src/instructions/deposit.rs) · [Mã chốt payout tham chiếu](https://github.com/LuKresXD/SCBC-Hackathon-2026/blob/8d0f3210b9b4152a7575323081273cf0ad425442/programs/traxis_vault/src/instructions/finalize_vault.rs)

## 7. Bunny Vault trên local validator

[Bunny Vault](../bunny-vault/README.md) quản lý tiền gửi theo cổ phần trong pool lending và hỗ trợ mở vị thế YES/NO có đòn bẩy. Website dùng ví ngoài tương thích Wallet Standard để ký giao dịch. Smart Wallet Devnet trên website vẫn dùng chương trình cũ và chưa kết nối với Bunny Vault.

## 8. Quyết định cần duyệt trước vòng tiếp theo

| Nội dung | Phạm vi đề xuất để duyệt |
|---|---|
| **Sản phẩm trọng tâm** | Smart Wallet là điểm vào nhận USDC. Lending tự động phục vụ vốn nhàn rỗi. Native Basket phục vụ phần vốn người dùng chọn đầu tư theo rổ tham chiếu Kalshi. |
| **Ai tạo và ai duyệt** | Hệ thống tự đề xuất leg và tỷ trọng. Đội vận hành kiểm tra, duyệt và phát hành. Nhà đầu tư chọn rổ đã duyệt và số vốn muốn nạp. |
| **Trọng tâm AI** | Dùng tín hiệu phụ thuộc biến động giá có dấu để chọn rổ và tỷ trọng. Giữ baseline làm mặc định trong khi mở rộng kiểm định LightGBM ở cấp rổ. |
| **Phạm vi rổ đầu tiên** | 3–5 leg Kalshi, có ticker và phía cụ thể, trọng số khóa khi phát hành và giới hạn mỗi event. Vĩ mô và công nghệ là hai nhóm ưu tiên dựa trên chiến lược mẫu hiện có. |
| **Sản phẩm mở rộng** | Chốt Tranches và Earn Note tiếp tục ở demo hay vào một đợt phát hành riêng. Lending Mainnet hiện là luồng ký trên ví người dùng. |
| **Chính sách lending tự động** | Chốt giao thức, mức dự phòng, quyền tự động, điều kiện chuyển giữa lender và cách xử lý khi lender rút chậm hoặc chỉ trả được một phần. |
| **Cơ chế tiền và chi trả** | Chốt giá phát hành, phí, giới hạn nhận vốn, nguồn dự trữ, quyền ghi kết quả, chính sách sự kiện hoãn và điều kiện quy đổi về Smart Wallet. |

### Sau khi phạm vi được duyệt

1. Hoàn thiện màn xem bản nháp và quyết định duyệt/phát hành. Ghi phiên bản rổ và điều khoản để replay.
2. Mở rộng kiểm định Kalshi ở cấp rổ. So baseline, LightGBM Kalshi-only và phương án có thêm Polymarket trên cùng tập kiểm định.
3. Mô phỏng chuỗi **nạp Smart Wallet → lending tự động → giữ chỗ vốn → rút phần thiếu → đầu tư rổ → quy đổi về Smart Wallet**. Kiểm thử rút chậm, lender chỉ cho rút một phần, thiếu dự trữ chi trả và gửi lại thao tác.
4. Sau khi luồng mô phỏng được nghiệm thu, kiểm thử quyền ký và đối soát luồng tích hợp ở môi trường thử nghiệm. Lending tự động và Native Basket tiền thật có mốc nghiệm thu riêng.

### Bằng chứng tại thời điểm lập bản này

Mô tả dựa trên mã hiện có trong workspace và các báo cáo kiểm định được liên kết. Suite website chạy **25 test đạt**, gồm chọn rổ, ràng buộc tỷ trọng, P&L GMT+7, ledger mô phỏng, Smart Wallet plan và hỗ trợ lending. Kết quả test phản ánh các luồng được kiểm thử trong repo. Luồng và thông số Native Basket ở phần dự kiến là nội dung để duyệt. [Kiểm thử website](tests) · [Báo cáo thực nghiệm Kalshi](../output/senthos-reproduction/README.md)
