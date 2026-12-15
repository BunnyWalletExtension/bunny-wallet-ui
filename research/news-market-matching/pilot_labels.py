"""Provisional rules for the December pilot. These labels require independent review."""
from control_queries import CASES

# Each entry records a source-level interpretation and the assumed reference period.
# Membership in the source collection is only for proposing judgments. The ranker never sees it.
GROUPS = [
    ('fed-dec', 2, 'KXFED-26DEC KXFEDDECISION-26DEC',
     'Thông cáo nêu cả mức tăng 25 bps và cận trên 4,25%. Có thể đối chiếu cả kết quả YES và NO.',
     'US-FED'),
    ('fed-dec', 1, 'KXFED-26DEC KXFEDDECISION-26DEC',
     'Tiêu đề gắn với kỳ họp tháng 12 theo nguồn hoặc cửa sổ thu. Thiếu mức thay đổi cụ thể.',
     'RSS-monetary20261209a RSS-monetary20261209b NEWS-FED-d9df337a9692 NEWS-FED-dc0027974589 '
     'NEWS-FED-e301152a2ab4 NEWS-FED-78a1949178d5 NEWS-FED-565bc0e32623 NEWS-FED-5f1536d674ad '
     'NEWS-FED-00789dfa0d2d NEWS-FED-0b474d201e03'),
    ('fed-dec', None, '',
     'Tin gộp quyết định hiện tại và dự báo nhiều lần tăng sau đó. Cần soát kỳ và mốc phiên bản.',
     'NEWS-FED-aec9983c8f0f NEWS-FED-0acefa24e961'),
    ('fed-oct', 1, 'KXFED-26OCT KXFEDDECISION-26OCT',
     'Biên bản FOMC ghi rõ ngày họp tháng 10, thiếu con số hoặc quyết định cụ thể.',
     'RSS-monetary20261118a'),
    ('cpi-nov', 2, 'KXCPIYOY-26NOV',
     'Tiêu đề ghi số CPI năm 3,7% kết thúc tháng 11. Giả định năm 2026 theo cửa sổ nguồn, cần xác nhận.',
     'NEWS-CPI-968c09c1a27c'),
    ('cpi-nov', 1, 'KXCPI-26NOV KXCPIYOY-26NOV',
     'Có liên hệ với kỳ CPI tháng 11 trong cửa sổ thu. Thiếu số liệu hoặc thước đo để chọn ngưỡng.',
     'NEWS-CPI-343c0ff0c59f NEWS-CPI-993cb9925eda NEWS-CPI-06feb8d498bb NEWS-CPI-6e9999de40f7 '
     'NEWS-CPI-6f04382f25cf NEWS-CPI-273db7b202ca'),
    ('cpi-fed', 1, 'KXCPI-26NOV KXCPIYOY-26NOV KXFED-26DEC KXFEDDECISION-26DEC',
     'Tiêu đề nhắc cả CPI và Fed. Kỳ dựa trên cửa sổ thu, thiếu dữ kiện để chọn kèo riêng.',
     'NEWS-CPI-f42e74758d53 NEWS-CPI-6d4337fb2f03 NEWS-CPI-a22fe86bb320'),
    ('shutdown', 1, 'KXGOVSHUTLENGTH-26JAN01',
     'Diễn biến lập pháp hoặc kết thúc đóng cửa năm 2025 liên quan đến thời lượng. Cần mốc OPM để xét số ngày.',
     'US-LAW NEWS-POL-53a21d66724a NEWS-POL-397bac71c459 NEWS-POL-187da34adc34 NEWS-POL-6653b4752712 '
     'NEWS-POL-0a3021ea4758 NEWS-POL-f2627b61bc27 NEWS-POL-e3f843189071 NEWS-POL-8cd1bf9bff6c '
     'NEWS-POL-959d2236dc5e NEWS-POL-ae84538277ee'),
    ('other', 0, '',
     'Quản lý ngân hàng, dịch vụ thanh toán, cuộc thi, khảo sát hoặc lãi suất chiết khấu nằm ngoài năm series.',
     'RSS-enforcement20261211a RSS-bcreg20261210a RSS-orders20261204a RSS-other20261201a '
     'RSS-bcreg20261125b RSS-bcreg20261125a RSS-monetary20261124a RSS-other20261120b '
     'RSS-other20261120a RSS-enforcement20261119a RSS-bcreg20261113a RSS-other20261112a'),
]
PROPOSALS = {key: (group, grade, events.split(), reason)
             for group, grade, events, reason, ids in GROUPS for key in ids.split()}
if len(PROPOSALS) != sum(len(row[-1].split()) for row in GROUPS):
    raise ValueError('Repeated source in pilot labels')


def propose(query, docs):
    if query['track'] == 'control':
        text, target = CASES[int(query['_id'].split('-')[1])-1]
        if text != query['text']:
            raise ValueError('Control version mismatch')
        if not target:
            return 'control-other', {}, 'Outside the observed catalog'
        event = target[:-1] if target.endswith('*') else next(
            d['event_ticker'] for d in docs if d['ticker'] == target)
        grades = {d['_id']: (2 if d['ticker'] == target else 1)
                  for d in docs if d['event_ticker'] == event}
        return event, grades, target
    group, grade, events, why = PROPOSALS[query['source_id']]
    if grade is None:
        return group, None, why
    grades = {d['_id']: grade for d in docs if d['event_ticker'] in events}
    if events and not grades:
        if query['track'] != 'B_reread_diagnostic':
            raise ValueError(f"Missing expected event for {query['_id']}")
        why = 'Kỳ tham chiếu gốc đã qua, snapshot đọc lại thiếu các hợp đồng cùng kỳ. ' + why
    return group, grades, why
