# BunnyWallet · Discover và danh mục dự đoán trên Solana

BunnyWallet kết nối tin sự kiện với các hợp đồng dự đoán trên Kalshi. Người dùng có thể khám phá tin, xem kèo liên quan, thử rổ dự đoán, theo dõi danh mục và quản lý USDC.

[Đặc tả sản phẩm](BUNNYWALLET_PRODUCT_SPEC.md) · [Kết quả benchmark](research/news-market-matching/results/README.md) · [Roadmap truy xuất](BUNNYWALLET_NEWS_MODEL_ROADMAP.md) · [Chạy thử Discover](research/news-market-matching/STAGE5.md)

**Discover với Granite, FAISS và SQLite** · [Kết quả tối ưu và cách chạy](research/similarity-search/RESULTS.md). Dùng `npm run dev:discover` trên máy đã có môi trường Python và checkpoint.

## Chạy website thử nghiệm

Dùng Node.js từ 22.18 và npm.

```sh
npm ci
npm run dev
```

### Kalshi Demo

Mở [Portfolio → Kalshi Demo](http://localhost:3000/app#kalshi-demo) và chọn **Browse Kalshi Demo markets**. Danh sách, giá mua bán và lịch sử giá lấy từ [Demo API](https://docs.kalshi.com/getting_started/demo_env). Không cần tài khoản để xem dữ liệu. Giá và thanh khoản demo có thể khác thị trường thật.

Để đặt lệnh, tạo API key RSA trên [Kalshi Demo](https://demo.kalshi.co/). Chỉ dùng khóa Demo. Nhập Key ID và chọn file PEM trong giao diện localhost hoặc HTTPS. Web Crypto nhập khóa vào bộ nhớ tab, ký RSA-PSS SHA-256 và gửi ID cùng chữ ký qua endpoint cố định của BunnyWallet. Tệp khóa không được gửi đến máy chủ. Tải lại trang hoặc bấm Disconnect để ngắt kết nối.

Chế độ **Kalshi Demo** gửi [lệnh V2](https://docs.kalshi.com/api-reference/orders/create-order-v2) fill-or-kill theo giá giới hạn. YES dùng bid, NO dùng ask với giá YES bù. Số tiền xem trước chưa gồm phí. Khi không nhận được phản hồi, kiểm tra trên Kalshi Demo trước khi thử lại. Portfolio hiển thị số dư và vị thế chưa tất toán. **Local paper** là chế độ mô phỏng nội bộ 1×–3×. Cả hai chế độ đều không vay từ Bunny Vault.

[Discover](http://localhost:3000) tổng hợp tin từ 19 luồng RSS của 12 nguồn. Lọc theo chủ đề, theo dõi nguồn, lưu bài và mở **Related markets** để tìm sự kiện hoặc hợp đồng Kalshi liên quan. Bài đã lưu và danh sách theo dõi nằm trong trình duyệt. Discover chỉ hiển thị bài lấy tự động từ nguồn tin. Số bên cạnh mỗi nguồn cho biết có bao nhiêu bài khớp với tab, chủ đề và từ khóa đang chọn. Đường dẫn cũ `/practice` chuyển về Discover.

Mỗi thẻ tin có thể hiển thị một kèo **Kalshi Demo · More in** theo chủ đề. Nhấn để xem tối đa 6 kèo cùng chủ đề và giá chào YES/NO. Chọn kèo để xem biểu đồ giá chào và đặt lệnh mô phỏng với đòn bẩy 1×, 2× hoặc 3×. Danh sách ưu tiên sự kiện có tên hoặc từ khóa trùng với tin. [Danh mục theo chủ đề](lib/topic-catalog.ts) lấy mẫu các chuỗi sự kiện đang mở, dùng chung dữ liệu trong 60 giây. Giá và trạng thái hợp đồng được kiểm tra lại trước khi ghi lệnh mô phỏng.

Khi tab đang hiển thị, Discover kiểm tra tin mới mỗi 5 phút. [Bộ đọc RSS](lib/news-server.ts) lấy tối đa 20 bài trong 7 ngày gần nhất cho mỗi luồng, gộp các bài trùng và giữ kết quả cũ tối đa 24 giờ khi nguồn gặp lỗi. Với `npm run dev:discover`, API và dịch vụ Python cùng đọc `output/discover-news.json` để xác minh tiêu đề theo ID bài báo. Bài đã rời bảng tin vẫn đọc được từ Saved qua liên kết gốc, nhưng không thể tra lại thị trường theo ID đó.

Vào [dashboard](http://localhost:3000/app) để xem phân bổ, theo dõi Portfolio và thử tất toán mô phỏng. [Vault](http://localhost:3000/vault) dùng pool USDC nội bộ trên Devnet khi được cấu hình.

Dùng `npm run check`, `npm test` và `npm run build` để kiểm tra kiểu, chạy kiểm thử và tạo bản production. Website có thể chạy độc lập với dịch vụ Python. Nhánh xếp hạng thử nghiệm trên máy chủ mặc định tắt. Các tệp ở `../output/` và các dự án cùng workspace chỉ có trên máy phát triển.

Trong mỗi chiến lược, **Basket** tham gia trực tiếp theo vị thế mẫu, **Risk tranches** chia một pool mô phỏng 5.000 USD theo tỷ lệ Senior 60%, Mezzanine 25%, Junior 15%, còn **Earn Note** dùng phần lãi mô hình để mua hợp đồng. Giả định Earn Note tích lũy lãi 30 ngày ở APY 5% trước giai đoạn dự đoán. Khi tất toán, pool hoàn vốn theo thứ tự Senior, Mezzanine, Junior, rồi chia lợi nhuận còn lại theo mức trần 3% cho Senior và 8% cho Mezzanine trước khi Junior nhận phần dư. Đây là tham số minh họa của demo. Portfolio đối chiếu tiền nhận theo từng sản phẩm và có thể mở kỳ mới sau khi tất toán, vẫn giữ lịch sử từng kỳ.

<details>
<summary>Kế hoạch MVP ban đầu cho danh mục được quản lý</summary>

## 1. Mô hình sản phẩm

| Vai trò | Làm được gì |
| --- | --- |
| Nhà đầu tư | So sánh chiến lược, đọc điều khoản, phân bổ vốn, xem thành phần rổ, P&L, lịch sử thay đổi và tiến độ hoàn tiền. |
| Người quản lý | Tạo chiến lược, đề xuất thành phần, hạn mức, thời gian đóng nhận vốn và quy tắc xử lý vị thế. Theo dõi tiến độ khớp và đề xuất giảm rủi ro. |
| Người duyệt | Duyệt phiên bản, duyệt điều chỉnh trong phạm vi đã công bố, tạm dừng mở vị thế mới và xử lý chênh lệch đối soát. |

Một **chiến lược** mô tả mục tiêu, phương pháp chọn vị thế và rủi ro. Một **kỳ đầu tư** gắn với phiên bản chiến lược, danh sách vị thế ban đầu, cửa sổ nhận vốn và điều kiện trả tiền. Người dùng tham gia cùng kỳ theo tỷ lệ vốn góp. Mỗi kỳ có sổ cái riêng để theo dõi tiền, vị thế, phí và nghĩa vụ trả tiền.

Hai chiến lược mẫu là **Vĩ mô đa sự kiện** và **Sự kiện công nghệ**. Mỗi rổ có 3–5 vị thế có lịch phân giải phù hợp với kỳ. Có thể dùng dữ liệu lịch sử hoặc bộ tình huống kiểm thử khi thị trường đang mở thiếu vị thế phù hợp. MVP quản lý theo quy tắc với người duyệt. Điều chỉnh trong kỳ phải nằm trong giới hạn đã công bố và được ghi lại trong lịch sử.

## 2. Chức năng cần có

| Màn hình | Chức năng MVP | Tiêu chí nghiệm thu |
| --- | --- | --- |
| **Chiến lược** | Danh sách chiến lược, lọc theo chủ đề, thời hạn và trạng thái nhận vốn. Hiển thị hạn mức, mức lỗ theo kịch bản và trạng thái dữ liệu. | Người dùng chọn được kỳ đang mở và thấy ngay những điều kiện ảnh hưởng đến khoản đầu tư. |
| **Chi tiết chiến lược** | Luận điểm, danh sách ticker và phía YES/NO, tỷ trọng, mức tập trung theo nhóm sự kiện, thời gian dự kiến, điều kiện tất toán, phí và lịch sử điều chỉnh. | Hiển thị đúng phiên bản đang mở. Tách kết quả mô phỏng, vốn góp, giá trị ước tính và tiền đã trả. |
| **Phân bổ vốn** | Nhập số vốn mô phỏng, xem phần sở hữu dự kiến, khoản phí, hạn mức và điều khoản. Xác nhận yêu cầu đầu tư hoặc hủy trước khi chốt kỳ theo quy tắc công bố. | Hai lần gửi cùng mã yêu cầu chỉ ghi nhận một khoản. Hệ thống từ chối khoản vượt hạn mức hoặc phiên bản đã thay đổi. |
| **Danh mục** | Giá vốn, tiền chưa giải ngân, số lượng thực khớp từng vị thế, NAV ước tính, lãi/lỗ đã ghi nhận, phí, dòng thời gian và lịch sử giao dịch. | Sau khi tải lại, danh mục hiển thị cùng số liệu. Giá cũ, thiếu thanh khoản và vị thế đang tranh chấp có trạng thái riêng. |
| **Tất toán và nhận tiền** | Theo dõi vị thế đang giao dịch, chờ kết quả, tranh chấp, đã có kết quả cuối cùng và đã ghi nhận tiền. Hiển thị phần của nhà đầu tư và thao tác nhận tiền mô phỏng. | Một vị thế chưa phân giải giữ kỳ ở trạng thái chờ. Khi mọi vị thế đã đóng hoặc tất toán, tổng tiền trả khớp sổ cái sau phí. |
| **Vận hành** | Bản nháp và duyệt chiến lược, lịch nhận vốn, giới hạn theo market/nhóm sự kiện, báo giá theo độ sâu, hàng đợi xử lý từng lệnh, đối soát và nhật ký duyệt. | Có thể tái hiện được ai đã duyệt phiên bản nào, lệnh nào khớp hoặc lỗi và số tiền còn lại của kỳ. |

## 3. Luồng vận hành một kỳ

1. **Tạo và duyệt.** Người quản lý đề xuất rổ, tỷ trọng, kỳ hạn và hạn mức. Người duyệt kiểm tra điều khoản phân giải, độ sâu ở quy mô dự kiến và kịch bản nhiều vị thế cùng thua. Bản duyệt tạo một phiên bản có mã, ngày duyệt và điều khoản cố định cho đợt nhận vốn.
2. **Nhận vốn và chốt kỳ.** Nhà đầu tư tham gia trước hạn. Khi đóng đợt, hệ thống chốt tổng vốn và tỷ lệ sở hữu. Nếu hụt mức vốn tối thiểu hoặc thị trường thay đổi trước giải ngân, áp dụng điều khoản đã công bố để hủy kỳ và trả số dư.
3. **Giải ngân và quản lý.** Tính số lượng theo ngân sách, phí, độ sâu và mức giá tối đa. Lưu mã yêu cầu và trạng thái từng lệnh. Với lệnh khớp một phần, giữ nguyên phần đã khớp, đối soát trước khi gửi lại, dừng ở giới hạn đã duyệt và để phần chưa giải ngân trong số dư kỳ.
4. **Định giá và theo dõi.** NAV ước tính bằng tiền mặt cộng giá trị thoát ròng của vị thế đang mở và khoản phải thu đã xác định, sau khi trừ chi phí chưa ghi nhận. Khoản đã vào tiền mặt chỉ được tính một lần. Khi thiếu dữ liệu hoặc độ sâu, đánh dấu NAV là ước tính thiếu và hiển thị mốc dữ liệu gần nhất. Phí và số tiền dùng đơn vị nguyên nhỏ nhất của tài sản thanh toán.
5. **Tất toán và chi trả.** Đối chiếu số tiền cuối cùng của từng vị thế, khóa dữ liệu kỳ và chia số tiền ròng theo tỷ lệ góp vốn. Các yêu cầu nhận tiền có mã dùng một lần. MVP cho rút sau khi kết thúc kỳ. Điều khoản hiển thị rõ khả năng chậm thanh toán nếu có sự kiện bị trì hoãn hoặc tranh chấp.

Ví dụ mô phỏng, một kỳ nhận 1.000 USDC và nhà đầu tư góp 100 USDC. Nếu số tiền cuối kỳ còn 860 USDC sau phí, phần sở hữu 10% nhận 86 USDC. Màn hình vẫn ghi riêng vốn góp 100 USDC, số tiền nhận 86 USDC và lỗ 14 USDC.

## 4. Kiến trúc đề xuất

- **Website** dùng Next.js và TypeScript. Các màn hình chính là Strategies, Strategy Detail, Invest, Portfolio và Ops. Trình duyệt gọi API của BunnyWallet. Nguồn khóa ví và ký giao dịch cho giai đoạn on-chain đi qua ví Solana ngoài website.
- **API và cơ sở dữ liệu** quản lý `Strategy`, `StrategyVersion`, `Cohort`, `Subscription`, `Order`, `Fill`, `CashEntry`, `Valuation` và `Payout`. PostgreSQL giữ sổ cái và nhật ký. Các thao tác phân bổ vốn, ghi nhận khớp và nhận tiền dùng giao dịch cơ sở dữ liệu cùng khóa chống trùng.
- **Worker và bộ kết nối** lấy dữ liệu định kỳ, xử lý báo giá, khớp/tất toán mô phỏng và đối soát. Tách bộ lấy dữ liệu Kalshi khỏi bộ thực thi. Số dư và chế độ chạy xuất hiện rõ trên từng màn hình.
- **Nguồn thị trường** dùng API công khai Kalshi cho danh sách, chi tiết và độ sâu. Đường thực thi Solana cần được chứng minh riêng cho cùng ticker và cùng điều khoản tất toán. Tài liệu Jupiter mô tả thị trường Kalshi là legacy và lệnh mua mới bị từ chối. [Kalshi Markets](https://docs.kalshi.com/api-reference/market/get-markets) · [Kalshi Order Book](https://docs.kalshi.com/api-reference/market/get-market-orderbook) · [Jupiter Prediction Guide](https://developers.jup.ag/docs/guides/how-to-build-a-prediction-market-app-on-solana)

## 5. Lộ trình triển khai

| Mốc | Công việc chính | Kết quả để chốt mốc |
| --- | --- | --- |
| **Tuần 1 · Nền tảng website** | Tạo ứng dụng, sơ đồ màn hình, API dữ liệu và schema đầu tiên. Chọn hai chiến lược mẫu. Lấy ticker, điều khoản, sổ lệnh và kết quả Kalshi theo định danh. | Website có danh sách và màn chi tiết. Một bộ dữ liệu mẫu có thể nạp lại để tái hiện kết quả. |
| **Tuần 2 · Chiến lược và quản trị rủi ro** | Làm luồng tạo, duyệt, mở kỳ và lưu phiên bản. Xây giới hạn tập trung, kiểm tra giá cũ, mô phỏng nhiều vị thế cùng thua và tính phí theo kịch bản. | Hai kỳ mẫu có tỷ trọng, điều khoản, hạn mức, báo cáo rủi ro và nhật ký duyệt. |
| **Tuần 3 · Đầu tư và khớp lệnh** | Làm màn xác nhận phân bổ, chốt kỳ, sổ cái và xử lý lệnh theo độ sâu. Thử khớp thiếu, hết hạn báo giá và hủy phần dư. | Hai tài khoản mô phỏng cùng tham gia một kỳ. Khớp thiếu và thao tác gửi lại giữ đúng số dư, số lượng và phí. |
| **Tuần 4 · Portfolio và tất toán** | Tính NAV, đối chiếu kết quả cuối cùng, xử lý vị thế chậm và ghi payout theo tỷ lệ góp vốn. Bổ sung lịch sử thay đổi và xuất đối soát. | Theo dõi được toàn bộ vòng đời. Số tiền nhận của mọi tài khoản cộng lại bằng số dư phân bổ của kỳ sau phí và làm tròn. |
| **Tuần 5 · Kiểm thử và môi trường thử nghiệm** | Chạy E2E cho hai chiến lược, kiểm thử đồng thời, dữ liệu cũ, API gián đoạn, tải lại, kết quả thay đổi trước khi chốt và nhận tiền lặp. Hoàn thiện giao diện mobile và quyền vận hành. | Có website staging và kịch bản chạy lại từ đầu. Tất cả ca nhận tiền, chốt kỳ và đối soát phải đạt trước khi mời người thử. |
| **Tuần 6 · Thử nghiệm người dùng và quyết định on-chain** | Cho người dùng thử chọn một chiến lược, hiểu điều khoản và nhận tiền mô phỏng. Song song, xác minh đường mua, giữ và nhận payout từ ví Solana cho một ticker. | Có báo cáo lỗi và điểm vướng, số liệu thử nghiệm, quyết định tiếp tục hoặc hoãn mốc thực thi on-chain dựa trên bằng chứng. |

**Chỉ số MVP.** Theo dõi tỷ lệ hoàn thành thao tác đầu tư, thời gian từ chọn chiến lược đến xác nhận, tỷ lệ lệnh khớp đủ và thời gian đối soát. Tiêu chí chặn phát hành gồm ghi nhận vốn trùng, trả tiền trùng, sai số giữa tiền trả và sổ cái sau làm tròn, hoặc NAV bị gắn nhãn mới khi dữ liệu đã cũ.

## 6. Điều kiện để mở rộng

| Hạng mục | Điều kiện triển khai |
| --- | --- |
| **Testnet và vault Solana** | Chứng minh đúng định danh thị trường, quyền ký, quyền nắm vị thế và quyền nhận payout. Làm luồng nạp, ghi phần sở hữu, nhận lại tài sản và đối chiếu với sổ cái. Kiểm tra quyền tạm dừng, nâng cấp và xử lý khi nhà cung cấp gián đoạn. |
| **Giao dịch tiền thật** | Xác định phạm vi người dùng và điều kiện sử dụng từ nhà cung cấp, có kiểm định lưu ký và thực thi độc lập, kiểm tra quy trình sự cố, hạn mức vận hành và đối soát tài sản. |
| **Gợi ý chiến lược bằng học máy** | Tích lũy dữ liệu lịch sử có mốc thời gian, kiểm định ngoài mẫu và theo nhóm sự kiện, so sánh với cách phân bổ theo quy tắc sau phí và trượt giá. Giữ bước duyệt của người vận hành khi xuất bản phiên bản. |
| **Tranches và Earn** | Chỉ thử phân tầng khi có thể đối chiếu dòng tiền của vault. Với chiến lược dùng lãi Earn, xác minh phần lãi thực thu, phí, kỳ hạn và khả năng rút để hoàn vốn trước khi thiết kế PPN. |
| **Cho vay thế chấp** | Có token đại diện quyền sở hữu, nguồn định giá có thể kiểm chứng, dữ liệu giá thoát theo quy mô và quy trình thanh lý đã kiểm thử. |

## 7. Việc cần bắt đầu ở sprint đầu

- Tạo khung website và luồng **Chọn chiến lược → Xem chi tiết → Phân bổ vốn mô phỏng**.
- Định nghĩa schema kỳ có phiên bản, điều kiện nhận vốn và kết thúc. Tạo hai fixture với ticker nguồn, mốc thời gian, tỷ trọng và kết quả dự kiến.
- Chuyển bộ đọc Kalshi và phép tính theo độ sâu có ca kiểm thử. Dựng luồng kiểm tra độc lập **đọc market → báo giá → tạo lệnh mô phỏng → ghi fill**.
- Chốt trạng thái kỳ và ma trận phân quyền vận hành. Chạy thử một kỳ có hai nhà đầu tư để phát hiện lỗi chia tiền trước khi mở rộng giao diện.

</details>

## Tính năng của website

### Bunny Vault

Đường dẫn `/lending` chuyển đến `/vault`. Trang này dùng [Bunny Vault](../bunny-vault/README.md) cho thanh khoản chung của lệnh YES/NO 2× và 3×. Đặt `BUNNY_VAULT_DEVNET_ORACLE` bằng địa chỉ công khai của oracle sau khi tạo pool Devnet. Khi thiếu cấu hình, chức năng nạp và rút bị khóa. Kiểm thử contract thực hiện trên validator cục bộ. Màn đặt lệnh paper chưa gửi lệnh on-chain.

### Smart Wallet và kế hoạch Vault

Website dò Smart Wallet theo địa chỉ ví ngoài trên **Devnet**. Người dùng có thể tạo ví một lần, nạp Devnet USDC `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` theo số tiền và rút USDC về ví ngoài. Địa chỉ Smart Wallet dùng PDA của chương trình Devnet cũ qua RPC. Smart Wallet tách biệt với Bunny Vault. Ví Wallet Standard phải hỗ trợ `solana:devnet`. Có thể cấu hình `SOLANA_DEVNET_RPC_URL` để dùng RPC Devnet riêng.

**Managed Vault** dùng số dư Devnet để xem trước phân bổ theo mục tiêu, kỳ hạn và ngân sách nhập. Chênh lệch giữa số dư Smart Wallet và phần vào Vault được hiển thị là vốn dự kiến sang lending. Lộ trình hiển thị là tham chiếu từ lãi suất Mainnet. Gửi tiền từ Smart Wallet vào vault dự đoán và tự thực thi lending cần chương trình Smart Wallet và vault trên Mainnet cùng bộ kết nối CPI cho các giao thức được chọn.

### Managed vault mô phỏng

Nạp USDC mô phỏng vào **Paper wallet**, chuyển số vốn muốn đầu tư vào vault, rồi chọn mục tiêu và kỳ hạn. Mục tiêu ánh xạ sang điểm chấp nhận rủi ro nội bộ. Kỳ hạn Short, Medium và Long tương ứng 30, 60 và 90 ngày mô phỏng. Vault chọn rổ mẫu có kỳ phân giải dài nhất vẫn nằm trong kỳ hạn, sau đó kiểm tra hạn mức tầng trước khi báo phương án.

| Mục tiêu | Điểm chấp nhận rủi ro | Trần vốn vào rổ dự đoán | Tỷ trọng Senior / Mezzanine / Junior trong rổ |
| --- | ---: | ---: | --- |
| Income | 15/100 | 10% | 100% / 0% / 0% |
| Balanced | 50/100 | 25% | 60% / 40% / 0% |
| Speculation | 85/100 | 50% | 15% / 30% / 55% |

Màn xem trước hiển thị số USDC vào từng tầng, phần vốn chưa phân bổ và mức lỗ khi tất cả vị thế mẫu cùng thua. Điểm chấp nhận rủi ro mô tả lựa chọn của người dùng. Tỷ trọng và trần vốn là tham số của demo BunnyWallet. Mức phân bổ tối thiểu vào rổ là 25 USDC. Vốn mô phỏng chưa phân bổ được giữ bằng USDC trong kỳ.

Sau khi xác nhận, vốn đã phân bổ được giữ trong kỳ. Vốn nạp thêm vẫn có thể rút hoặc dùng vào kỳ sau. Tất toán ghi riêng tiền thu từ rổ và USDC chưa phân bổ được hoàn lại. Người dùng có thể rút số dư thanh khoản về ví mô phỏng. Website lưu sổ cái trong trình duyệt.

### Phân tích rủi ro và gợi ý phân bổ

Mở **Dependence review** trong chiến lược hoặc chọn 2–5 thị trường tại **Markets** để xem tín hiệu phụ thuộc giữa các cặp. Bộ phân tích dùng câu hỏi, nhóm sự kiện Kalshi và các yếu tố liên quan nếu đã được khai báo. Điểm số là quy tắc sàng lọc, chưa phải tương quan thống kê từ giá lịch sử.

Mở **Markets → Propose a basket**, chọn số vị thế và khoảng thời gian các hợp đồng còn mở. Có thể giới hạn theo Kalshi series ticker. Bộ chọn tự lấy market nhị phân còn mở có đủ lịch sử, thử tổ hợp 3–5 vị thế YES/NO và tối ưu tỷ trọng từ tương quan có dấu co về 0. Mỗi event góp tối đa một leg. Tỷ trọng mỗi leg nằm trong 10–50% và tổng bằng 100%. Mỗi cặp cần ít nhất 24 biến động giờ trùng trong cửa sổ 72 giờ. Dữ liệu live dùng giá YES khớp cuối giờ và báo mốc chấm cùng độ phủ. Kết quả là một **draft** có thể tải về để duyệt.

Trong menu **Signals**, tùy chọn **Price, volume and correlation · research preview** chạy ba LightGBM Kalshi trên 48 giờ trước mốc đề xuất. API đọc các trang tới hết cursor và lấy nến theo lô tối đa 100 hợp đồng. Mỗi tiến trình lưu tín hiệu theo giờ hoàn tất và phiên bản model. Các yêu cầu trùng dùng chung tín hiệu và tương quan đã tính. Bộ chọn mở rộng nhiều phương án và chỉ tính cặp cần xét. Web tối ưu biến động ở số chân đã chọn; replay Balanced còn xét phí, spread, tập trung và kịch bản tất toán.

Khi web đang chạy, dùng `npm run signals:warm` để chuẩn bị trước các tín hiệu cho cửa sổ kỳ hạn 45 ngày, hoặc `npm run signals:warm -- --watch` để cập nhật theo giờ. Đặt `BUNNY_WEB_ORIGIN` khi server dùng địa chỉ khác localhost:3000. Cache nằm trong bộ nhớ từng tiến trình web, khởi động lại sẽ nạp lại. Endpoint cũng tự nạp những mã còn thiếu khi người dùng yêu cầu.

So sánh baseline với LightGBM dùng 48 giờ sau cutoff, chạy lại chính bộ chọn của website trên dữ liệu Kalshi lưu trữ. Chi tiết, lệnh chạy và giới hạn replay nằm trong báo cáo nghiên cứu. Tệp cục bộ `../output/senthos-reproduction/README.md`, mục 8

**Build a portfolio** tạo phương án phân bổ mô phỏng dựa trên ngân sách, mục tiêu, kỳ hạn tối đa và mức lỗ chấp nhận trong kịch bản các vị thế đồng thời thua. Trình gợi ý xét tối đa 60% ngân sách cho mỗi chiến lược, tính theo từng tầng và giữ lại tiền mặt khi cần. Xác nhận ghi toàn bộ phương án vào sổ cái mô phỏng trong một lần cập nhật.

Để bật **Explain with Claude** trong môi trường thử nghiệm, khai báo `ANTHROPIC_API_KEY` và `ANTHROPIC_MODEL` chỉ trên máy chủ qua `.env.local`. Lời giải thích gửi tỷ trọng, mục tiêu, kỳ hạn và mức lỗ theo kịch bản. Sổ cái, địa chỉ ví, số dư và ngân sách tuyệt đối nằm ngoài dữ liệu gửi. Công cụ tính và xác nhận phương án hoạt động độc lập với Claude.

### Kiểm thử mô hình LightGBM trên website

Mở **Model Lab**, chọn một mẫu tổng hợp hoặc nhập mảng JSON gồm 20 số theo thứ tự `Column_0` đến `Column_19`. **Run inference** gọi máy chủ để tính xác suất phân loại và ước lượng độ lớn tương quan bằng hai mô hình Senthos đã huấn luyện. Website kiểm tra SHA‑256 của hai tệp LightGBM dạng văn bản và nạp cây một lần trong mỗi tiến trình. Bộ chạy hỗ trợ đúng định dạng cây số của hai tệp đã đối chiếu với LightGBM gốc.

Trong checkout hiện tại, `npm run dev` tìm tệp ở `../output/senthos-model-test`. Với checkout khác hoặc khi chạy production, đặt `SENTHOS_MODEL_DIR` thành đường dẫn máy chủ tới thư mục chứa `corr_class_classifier_lgbm.txt` và `corr_abs_regressor_lgbm.txt`. Lấy mô hình từ gói công khai và dùng công cụ trích xuất an toàn sang định dạng văn bản. Nhánh GitHub mang code và đầu vào mẫu tổng hợp. Tệp mô hình được cài riêng trên máy chạy. [Gói mô hình và tài liệu](https://github.com/LuKresXD/SCBC-Hackathon-2026/tree/main/traxis-correlation-deliverables)

Bản xuất chỉ ghi tên cột theo vị trí. Model Lab phục vụ kiểm thử suy luận với vector gốc. **Dependence Review** của Kalshi tiếp tục dùng heuristic theo câu hỏi, nhóm sự kiện và yếu tố chung.

### Lộ trình cải thiện mô hình

1. **Khôi phục đặc trưng và tạo bộ dữ liệu chuẩn.** Ghi tên, đơn vị, khoảng thời gian, cách xử lý thiếu dữ liệu và thứ tự cho từng cột. Tạo một số cặp chuẩn có vector và kết quả tham chiếu từ pipeline gốc. Nếu không xác minh được thứ tự, xây pipeline Kalshi có schema được phiên bản hóa và huấn luyện lại. Lấy chuỗi 1 giờ từ API candlestick, đối chiếu volume, bid/ask khi có và loại đoạn giá cũ hoặc thiếu dữ liệu thay vì mặc định biến động bằng 0. [Kalshi Historical Candlesticks](https://docs.kalshi.com/api-reference/historical/get-historical-market-candlesticks)
2. **Tách nhãn biến động giá và phụ thuộc tất toán.** Học tương quan có dấu theo kỳ hạn để hiểu hai vị thế cùng chiều hay ngược chiều, đảo dấu phơi nhiễm khi đổi YES sang NO. Xử lý riêng điều kiện loại trừ, bao hàm và các hợp đồng cùng một sự kiện. Rổ nhỏ có thể stress test trực tiếp trên các tổ hợp payout hợp lệ để tính xác suất mất vốn sau khi có mô hình xác suất chung được kiểm định.
3. **Đo ngoài mẫu theo thời gian và nhóm sự kiện.** Dùng mỗi fold huấn luyện trên lịch sử, chừa khoảng cách ít nhất bằng thời gian dùng để tạo nhãn rồi mới kiểm định. Giữ các market cùng sự kiện trong một nhóm và đánh giá thêm ở nhóm sự kiện chưa thấy. So sánh điểm heuristic hiện tại, tương quan lịch sử co về trung bình, logistic regression và LightGBM trên cùng các fold. Theo dõi PR‑AUC, precision tại ngưỡng, Brier score và biểu đồ hiệu chỉnh xác suất theo từng nhóm. [TimeSeriesSplit](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.TimeSeriesSplit.html) · [Probability calibration](https://scikit-learn.org/stable/modules/calibration.html)
4. **Đánh giá tác động ở cấp rổ.** So sánh bộ chọn rổ trên cùng kỳ hạn, quy mô và ngân sách với tỷ trọng đều và heuristic. Đo khả năng giảm tổn thất trong stress test, các ca bỏ sót phụ thuộc mạnh, chi phí sau phí và trượt giá, số lệnh khớp thiếu và tỷ lệ rổ không đủ dữ liệu. Chạy song song âm thầm trên Kalshi trước khi dùng điểm mới để tự động duyệt hoặc từ chối rổ.
