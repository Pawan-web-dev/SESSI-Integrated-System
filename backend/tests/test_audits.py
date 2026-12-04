"""Annual audit: company uploads four documents, officer assesses, shortfall + penalty, settlement."""
from tests.conftest import API, PDF_BYTES, register_and_approve
from tests.test_contributions import _employee

TYPES = ('fbr', 'bank', 'attendance', 'secp')


def _open(client, admin_headers, employer_id=None, year=2026, due='2099-12-31'):
    body = {'year': year, 'due_date': due} | ({'employer_id': employer_id} if employer_id else {})
    return client.post(f'{API}/admin/audits', json=body, headers=admin_headers)


def _upload(client, h, audit_id, doc_type, data=PDF_BYTES):
    return client.post(f'{API}/employer/audits/{audit_id}/documents', data={'doc_type': doc_type},
                       files={'file': ('d.pdf', data, 'application/pdf')}, headers=h)


def _setup(client, admin_headers):
    _, h = register_and_approve(client, admin_headers)
    for n, wage in ((1, 40_000), (2, 37_000)):
        client.post(f'{API}/employer/employees', json=_employee(n, wage), headers=h)
    c = client.post(f'{API}/employer/contributions', json={'month': '2026-10'}, headers=h).json()  # 2220 + 2220 = 4440
    client.post(f'{API}/employer/challans/{c["challan"]["challan_no"]}/pay', json={'channel': '1Bill'}, headers=h)
    assert _open(client, admin_headers).json() == {'created': 1, 'skipped': 0}
    audit = client.get(f'{API}/employer/audits', headers=h).json()[0]
    return h, audit


def _submit_all(client, h, audit_id):
    for t in TYPES:
        assert _upload(client, h, audit_id, t).status_code == 200
    return client.post(f'{API}/employer/audits/{audit_id}/submit', headers=h)


def test_open_is_idempotent_and_needs_future_date(client, admin_headers):
    _, h = register_and_approve(client, admin_headers)
    assert _open(client, admin_headers, due='2000-01-01').status_code == 400
    assert _open(client, admin_headers).json()['created'] == 1
    assert _open(client, admin_headers).json() == {'created': 0, 'skipped': 1}
    a = client.get(f'{API}/employer/audits', headers=h).json()[0]
    assert a['status'] == 'Documents Pending' and len(a['missing']) == 4


def test_cannot_submit_without_all_documents(client, admin_headers):
    h, a = _setup(client, admin_headers)
    _upload(client, h, a['id'], 'fbr')
    r = client.post(f'{API}/employer/audits/{a["id"]}/submit', headers=h)
    assert r.status_code == 400 and 'Bank statement' in r.json()['detail']
    assert _upload(client, h, a['id'], 'nope').status_code == 400
    assert _upload(client, h, a['id'], 'bank', b'not a pdf').status_code == 400


def test_correct_payment_is_compliant(client, admin_headers):
    h, a = _setup(client, admin_headers)
    assert _submit_all(client, h, a['id']).json()['status'] == 'Under Review'
    assert _upload(client, h, a['id'], 'fbr').status_code == 409  # locked after submit
    r = client.post(f'{API}/admin/audits/{a["id"]}/assess', json={'assessed_contribution': 4440}, headers=admin_headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body['status'] == 'Compliant' and body['shortfall'] == 0 and body['penalty'] == 0 and body['total_due'] == 0


def test_shortfall_adds_penalty_then_settle(client, admin_headers):
    h, a = _setup(client, admin_headers)
    _submit_all(client, h, a['id'])
    detail = client.get(f'{API}/admin/audits/{a["id"]}', headers=admin_headers).json()
    assert detail['declared_contribution'] == 4440 and detail['paid_contribution_now'] == 4440 and len(detail['months']) == 1
    r = client.post(f'{API}/admin/audits/{a["id"]}/assess', json={'assessed_contribution': 10_000, 'remarks': 'Unreported overtime'}, headers=admin_headers).json()
    assert r['status'] == 'Payment Due' and r['shortfall'] == 5560 and r['penalty'] == 556 and r['total_due'] == 6116
    assert client.post(f'{API}/admin/audits/{a["id"]}/assess', json={'assessed_contribution': 1}, headers=admin_headers).status_code == 409
    seen = client.get(f'{API}/employer/audits', headers=h).json()[0]
    assert seen['status'] == 'Payment Due' and seen['total_due'] == 6116
    s = client.post(f'{API}/admin/audits/{a["id"]}/settle', json={'reference': 'CH-123'}, headers=admin_headers).json()
    assert s['status'] == 'Settled' and s['settlement_ref'] == 'CH-123'


def test_return_lets_company_fix_documents_and_files_open(client, admin_headers):
    h, a = _setup(client, admin_headers)
    _submit_all(client, h, a['id'])
    assert client.post(f'{API}/admin/audits/{a["id"]}/return', json={'remarks': 'Bank statement is unreadable'}, headers=admin_headers).json()['status'] == 'Documents Pending'
    assert _upload(client, h, a['id'], 'bank').status_code == 200
    r = _submit_all(client, h, a['id']).json()
    doc = r['documents'][0]
    assert client.get(f'{API}/employer/audits/{a["id"]}/documents/{doc["id"]}/file', headers=h).content == PDF_BYTES
    assert client.get(f'{API}/admin/audits/{a["id"]}/documents/{doc["id"]}', headers=admin_headers).content == PDF_BYTES


def test_company_cannot_see_another_companys_audit(client, admin_headers):
    h1, a = _setup(client, admin_headers)
    _, h2 = register_and_approve(client, admin_headers, n=2)
    assert client.get(f'{API}/employer/audits', headers=h2).json() == []
    assert _upload(client, h2, a['id'], 'fbr').status_code == 404
    assert client.post(f'{API}/employer/audits/{a["id"]}/submit', headers=h2).status_code == 404


def test_company_pays_audit_amount(client, admin_headers):
    h, a = _setup(client, admin_headers)
    assert client.post(f'{API}/employer/audits/{a["id"]}/pay', json={'channel': '1Bill'}, headers=h).status_code == 409  # nothing due yet
    _submit_all(client, h, a['id'])
    client.post(f'{API}/admin/audits/{a["id"]}/assess', json={'assessed_contribution': 10_000}, headers=admin_headers)
    r = client.post(f'{API}/employer/audits/{a["id"]}/pay', json={'channel': '1Bill'}, headers=h)
    assert r.status_code == 200, r.text
    assert r.json()['status'] == 'Settled' and r.json()['settlement_ref'].startswith('1L-')
    assert client.post(f'{API}/employer/audits/{a["id"]}/pay', json={'channel': '1Bill'}, headers=h).status_code == 409


def test_officer_can_hide_and_show_popup(client, admin_headers):
    h, a = _setup(client, admin_headers)
    assert a['popup_enabled'] is True
    r = client.post(f'{API}/admin/audits/{a["id"]}/popup', json={'enabled': False}, headers=admin_headers)
    assert r.status_code == 200 and r.json()['popup_enabled'] is False
    assert client.get(f'{API}/employer/audits', headers=h).json()[0]['popup_enabled'] is False
    # whole year at once
    assert client.post(f'{API}/admin/audits/popup', json={'year': 2026, 'enabled': False}, headers=admin_headers).json() == {'updated': 0}
    assert client.post(f'{API}/admin/audits/popup', json={'year': 2026, 'enabled': True}, headers=admin_headers).json() == {'updated': 1}
    assert client.get(f'{API}/employer/audits', headers=h).json()[0]['popup_enabled'] is True
    assert client.post(f'{API}/admin/audits/popup', json={'year': 2025, 'enabled': False}, headers=admin_headers).json() == {'updated': 0}


def test_officer_can_extend_due_date(client, admin_headers):
    h, a = _setup(client, admin_headers)
    url = f'{API}/admin/audits/{a["id"]}/extend'
    assert client.post(url, json={'due_date': '2000-01-01'}, headers=admin_headers).status_code == 400  # not later than the current date
    r = client.post(url, json={'due_date': '2100-06-30'}, headers=admin_headers)
    assert r.status_code == 200 and r.json()['due_date'] == '2100-06-30'
    assert client.get(f'{API}/employer/audits', headers=h).json()[0]['due_date'] == '2100-06-30'
    _submit_all(client, h, a['id'])
    assert client.post(url, json={'due_date': '2100-12-31'}, headers=admin_headers).status_code == 409  # already submitted


def test_extend_due_date_for_all_or_selected(client, admin_headers):
    h, a = _setup(client, admin_headers)
    _, h2 = register_and_approve(client, admin_headers, n=2)
    client.post(f'{API}/admin/audits', json={'year': 2026, 'due_date': '2099-12-31', 'employer_id': None}, headers=admin_headers)  # opens the second company's audit
    both = client.get(f'{API}/admin/audits', headers=admin_headers).json()
    assert len(both) == 2
    url = f'{API}/admin/audits/extend'
    assert client.post(url, json={'year': 2026, 'due_date': '2000-01-01'}, headers=admin_headers).status_code == 400
    r = client.post(url, json={'year': 2026, 'due_date': '2100-01-31', 'audit_ids': [a['id']]}, headers=admin_headers).json()
    assert r == {'updated': 1, 'skipped': 0}
    dues = {x['id']: x['due_date'] for x in client.get(f'{API}/admin/audits', headers=admin_headers).json()}
    assert dues[a['id']] == '2100-01-31' and set(dues.values()) == {'2100-01-31', '2099-12-31'}
    _submit_all(client, h, a['id'])  # submitted audits are skipped
    assert client.post(url, json={'year': 2026, 'due_date': '2100-02-28'}, headers=admin_headers).json() == {'updated': 1, 'skipped': 1}
    assert client.post(url, json={'year': 2026, 'due_date': '2100-02-28'}, headers=admin_headers).json() == {'updated': 0, 'skipped': 2}


def test_popup_for_every_year_at_once(client, admin_headers):
    h, a = _setup(client, admin_headers)
    client.post(f'{API}/admin/audits', json={'year': 2025, 'due_date': '2099-12-31'}, headers=admin_headers)  # a second audit for the same company
    assert {x['popup_enabled'] for x in client.get(f'{API}/employer/audits', headers=h).json()} == {True}
    assert client.post(f'{API}/admin/audits/popup', json={'enabled': False}, headers=admin_headers).json() == {'updated': 2}
    assert {x['popup_enabled'] for x in client.get(f'{API}/employer/audits', headers=h).json()} == {False}
    assert client.post(f'{API}/admin/audits/popup', json={'year': 2025, 'enabled': True}, headers=admin_headers).json() == {'updated': 1}
