"""Registration: contact verification, submission, tracking and ESSI review."""
from tests.conftest import API, PASSWORD, registration_payload


def _submit(client, n=1, **kw):
    return client.post(f'{API}/registrations', json=registration_payload(client, n, **kw))


def test_submit_track_progress_approve(client, admin_headers):
    r = _submit(client)
    assert r.status_code == 201, r.text
    app_no = r.json()['app_no']
    assert r.json()['status'] == 'pending' and r.json()['employer_no'] is None

    # cannot log in before approval
    login = client.post(f'{API}/auth/login', json={'login_id': 'owner1@shop.example', 'password': PASSWORD})
    assert login.status_code == 403 and app_no in login.json()['detail']

    # tracking needs the right CNIC
    assert client.post(f'{API}/registrations/track', json={'app_no': app_no, 'cnic': '42101-1112201-1'}).status_code == 200
    assert client.post(f'{API}/registrations/track', json={'app_no': app_no, 'cnic': '42101-9999999-9'}).status_code == 404

    items = client.get(f'{API}/admin/applications', headers=admin_headers).json()
    app_id = items['items'][0]['id']
    assert items['counts']['pending'] == 1
    detail = client.get(f'{API}/admin/applications/{app_id}', headers=admin_headers).json()
    assert detail['employer_no_on_approval'] == '100-91-000001'
    assert detail['directorate'] == 'Malir Directorate' and detail['industry'] == 'Retail Shops'

    progressed = client.post(f'{API}/admin/applications/{app_id}/progress', json={'stage': 2, 'note': 'All documents clear'}, headers=admin_headers)
    assert progressed.json()['stage'] == 2

    approved = client.post(f'{API}/admin/applications/{app_id}/approve', headers=admin_headers).json()
    assert approved['status'] == 'approved' and approved['employer_no'] == '100-91-000001'
    assert [e['code'] for e in approved['events']] == ['final', 'docs', 'submitted']

    # log in with EIN, CNIC, e-mail or mobile
    for login_id in ('100-91-000001', '42101-1112201-1', 'owner1@shop.example', '03331112201'):
        assert client.post(f'{API}/auth/login', json={'login_id': login_id, 'password': PASSWORD}).status_code == 200, login_id

    # the applicant was notified
    subjects = [m['subject'] for m in client.get(f'{API}/demo/outbox', params={'q': 'owner1@shop.example'}).json()]
    assert {'Application received', 'Application update', 'Registration approved'} <= set(subjects)


def test_reject_then_register_again(client, admin_headers):
    _submit(client)
    app_id = client.get(f'{API}/admin/applications', headers=admin_headers).json()['items'][0]['id']
    assert client.post(f'{API}/admin/applications/{app_id}/reject', json={'reason': 'x'}, headers=admin_headers).status_code == 422
    r = client.post(f'{API}/admin/applications/{app_id}/reject', json={'reason': 'SECP certificate not readable'}, headers=admin_headers)
    assert r.json()['status'] == 'rejected'
    login = client.post(f'{API}/auth/login', json={'login_id': 'owner1@shop.example', 'password': PASSWORD})
    assert login.status_code == 403 and 'SECP certificate not readable' in login.json()['detail']
    # a rejected applicant may apply again with the same CNIC / e-mail
    assert _submit(client).status_code == 201


def test_validation_rules(client):
    assert _submit(client, 1, industry_code='00').json()['detail'] == 'Choose a valid Industry Classification.'
    assert _submit(client, 2, district='Lahore').json()['detail'] == 'Choose a valid district.'
    missing = _submit(client, 3, documents={'secp': 'a.pdf'})
    assert missing.status_code == 400 and missing.json()['detail'].startswith('Please upload: NTN')
    assert _submit(client, 4, password='weak').status_code == 400
    assert _submit(client, 5, declaration_accepted=False).status_code == 400
    assert _submit(client, 6, contact_token='bad').status_code == 401


def test_duplicate_cnic_rejected(client):
    assert _submit(client, 1).status_code == 201
    dup = _submit(client, 2, cnic='42101-1112201-1')
    assert dup.status_code == 409


def test_contact_codes_must_match(client):
    client.post(f'{API}/registrations/contact/codes', json={'mobile': '0333-1112299', 'email': 'a@b.example'})
    r = client.post(f'{API}/registrations/contact/verify', json={'mobile': '0333-1112299', 'email': 'a@b.example', 'mobile_code': '000000', 'email_code': '000000'})
    assert r.status_code == 400


def test_admin_endpoints_need_sign_in(client):
    assert client.get(f'{API}/admin/applications').status_code == 401
    assert client.post(f'{API}/admin/login', json={'username': 'admin', 'password': 'wrong'}).status_code == 401


def test_division_saved_with_district(client, admin_headers):
    assert _submit(client, 1, division='Hyderabad').json()['detail'] == 'The district does not belong to the chosen division.'
    assert _submit(client, 2, division='Karachi').status_code == 201
    assert _submit(client, 3).status_code == 201  # division left out: worked out from the district
    for item in client.get(f'{API}/admin/applications', headers=admin_headers).json()['items']:
        detail = client.get(f'{API}/admin/applications/{item["id"]}', headers=admin_headers).json()
        assert (detail['division'], detail['district']) == ('Karachi', 'Malir')


# ---------------------------------------------------------------- send back for correction (same application, no re-registering)
def _admin_app(client, admin_headers, app_no):
    items = client.get(f'{API}/admin/applications', params={'status': 'pending'}, headers=admin_headers).json()['items']
    return next(a for a in items if a['app_no'] == app_no)


def _correction_token(client, app_no, cnic='42101-1112201-1', mobile='0333-1112201', email='owner1@shop.example'):
    from tests.conftest import last_code

    who = {'app_no': app_no, 'cnic': cnic}
    assert client.post(f'{API}/registrations/correction/codes', json=who).status_code == 200
    r = client.post(f'{API}/registrations/correction/verify',
                    json=who | {'mobile_code': last_code(client, mobile), 'email_code': last_code(client, email)})
    assert r.status_code == 200, r.text
    return who, r.json()['contact_token']


def test_send_back_for_correction_and_resubmit(client, admin_headers):
    from tests.conftest import upload

    app_no = _submit(client).json()['app_no']
    app_id = _admin_app(client, admin_headers, app_no)['id']
    cnic = '42101-1112201-1'

    # the officer sends it back: a reason is required, only documents of this application can be flagged
    url = f'{API}/admin/applications/{app_id}/return'
    assert client.post(url, json={'reason': 'x'}, headers=admin_headers).status_code == 422
    assert client.post(url, json={'reason': 'Documents are not visible', 'documents': [{'doc_type': 'nope'}]}, headers=admin_headers).status_code == 400
    r = client.post(url, headers=admin_headers, json={'reason': 'NTN and bank details are not visible',
                                                       'documents': [{'doc_type': 'ntn', 'note': 'photo is blurred'}, {'doc_type': 'bank'}]})
    assert r.status_code == 200 and r.json()['status'] == 'correction'
    assert {d['doc_type'] for d in r.json()['documents'] if d['reupload_required']} == {'ntn', 'bank'}
    counts = client.get(f'{API}/admin/applications', params={'status': 'correction'}, headers=admin_headers).json()['counts']
    assert counts['correction'] == 1 and counts['pending'] == 0

    # still the same application: it can be tracked, and the company is told what to fix
    tracked = client.post(f'{API}/registrations/track', json={'app_no': app_no, 'cnic': cnic}).json()
    assert tracked['status'] == 'correction' and tracked['correction']['reason'] == 'NTN and bank details are not visible'
    assert {d['doc_type'] for d in tracked['correction']['documents']} == {'ntn', 'bank'}
    login = client.post(f'{API}/auth/login', json={'login_id': 'owner1@shop.example', 'password': PASSWORD})
    assert login.status_code == 403 and 'needs a correction' in login.json()['detail']
    # the officer cannot approve it while it waits for the company
    assert client.post(f'{API}/admin/applications/{app_id}/approve', headers=admin_headers).status_code == 409

    # the company proves who it is with codes sent to the registered mobile and e-mail
    assert client.post(f'{API}/registrations/correction/codes', json={'app_no': app_no, 'cnic': '42101-9999999-9'}).status_code == 404
    who = {'app_no': app_no, 'cnic': cnic}
    assert client.post(f'{API}/registrations/correction/verify', json=who | {'mobile_code': '000000', 'email_code': '000000'}).status_code == 400
    who, token = _correction_token(client, app_no)
    assert client.post(f'{API}/registrations/correction/open', json=who | {'contact_token': 'nope'}).status_code == 401
    opened = client.post(f'{API}/registrations/correction/open', json=who | {'contact_token': token}).json()
    assert opened['fields']['employer_name'] == 'Shop 1' and opened['correction']['round'] == 1
    assert {d['doc_type'] for d in opened['documents'] if d['reupload_required']} == {'ntn', 'bank'}

    # only the listed documents have to be uploaded again; the details can be corrected on the same form
    fields = dict(opened['fields'], ntn='7654321-0', employer_name='Shop One')
    body = who | {'contact_token': token, 'fields': fields}
    assert client.post(f'{API}/registrations/correction/submit', json=body).status_code == 400  # flagged documents missing
    docs = {k: upload(client, token, k, name=f'{k}.pdf').json()['file_id'] for k in ('ntn', 'bank')}
    done = client.post(f'{API}/registrations/correction/submit', json=body | {'documents': docs})
    assert done.status_code == 200, done.text
    assert done.json()['status'] == 'pending' and done.json()['app_no'] == app_no and done.json()['correction'] is None
    labels = [e['label'] for e in done.json()['events']]
    assert 'Sent back for correction' in labels and 'Corrections submitted' in labels
    # no longer waiting for a correction, so it cannot be submitted again
    assert client.post(f'{API}/registrations/correction/submit', json=body | {'documents': docs}).status_code == 409

    # back in the pending list with the corrected details and documents; approval works as usual
    detail = client.get(f'{API}/admin/applications/{app_id}', headers=admin_headers).json()
    assert detail['employer_name'] == 'Shop One' and detail['ntn'] == '7654321-0'
    assert not any(d['reupload_required'] for d in detail['documents'])
    assert client.post(f'{API}/admin/applications/{app_id}/approve', headers=admin_headers).json()['status'] == 'approved'


def test_correction_rounds_are_limited_and_final_rejection_closes(client, admin_headers):
    from app.models.registration import MAX_CORRECTIONS

    app_no = _submit(client).json()['app_no']
    app_id = _admin_app(client, admin_headers, app_no)['id']
    url = f'{API}/admin/applications/{app_id}/return'
    # an application can be sent back MAX_CORRECTIONS times; the company resubmits in between
    for i in range(MAX_CORRECTIONS):
        assert client.post(url, json={'reason': f'Please correct round {i + 1}'}, headers=admin_headers).status_code == 200
        who, token = _correction_token(client, app_no)
        fields = client.post(f'{API}/registrations/correction/open', json=who | {'contact_token': token}).json()['fields']
        assert client.post(f'{API}/registrations/correction/submit', json=who | {'contact_token': token, 'fields': fields}).status_code == 200
    again = client.post(url, json={'reason': 'One more time please'}, headers=admin_headers)
    assert again.status_code == 409 and 'reject' in again.json()['detail'].lower()
    # a final rejection closes it: it cannot be corrected any more
    assert client.post(f'{API}/admin/applications/{app_id}/reject', json={'reason': 'Documents are not genuine'}, headers=admin_headers).json()['status'] == 'rejected'
    assert client.post(f'{API}/registrations/correction/codes', json={'app_no': app_no, 'cnic': '42101-1112201-1'}).status_code == 409
