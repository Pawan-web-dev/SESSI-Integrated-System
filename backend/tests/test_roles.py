"""Staff roles: a Directorate's staff only see their own Directorate; the super admin manages Directorates and accounts."""
from app.core.roles import Role
from app.core.security import hash_password
from app.models import AdminUser
from tests.conftest import ADDRESS_AND_BANK, API, register_and_approve

PASSWORD = 'Staff@2026'
WORKER = {'full_name': 'Tariq Bashir', 'father_name': 'Bashir Ahmed', 'gender': 'MALE', 'cnic': '42101-5550001-1',
          'mobile': '0300-5550001', 'designation': 'Operator', 'employment_type': 'Permanent', 'monthly_wage': 40_000, **ADDRESS_AND_BANK}


def _staff(db, username, role, directorate_code=None, must_change=False):
    db.add(AdminUser(username=username, full_name=username.title(), role=role, directorate_code=directorate_code, active=True, email=f'{username}@essi.example',
                     password_hash=hash_password(PASSWORD), must_change_password=must_change))
    db.commit()


def _login(client, username, password=PASSWORD):
    r = client.post(f'{API}/admin/login', json={'username': username, 'password': password})
    assert r.status_code == 200, r.text
    return {'Authorization': f'Bearer {r.json()["access_token"]}'}


def _two_companies(client, admin_headers):
    """Company 1 in Malir (Directorate 100), company 2 in Hyderabad (Directorate 201); both approved, each with one worker."""
    out = []
    for n, district, cnic in ((1, 'Malir', '42101-5550001-1'), (2, 'Hyderabad', '42101-5550002-2')):
        ein, headers = register_and_approve(client, admin_headers, n, district=district)
        r = client.post(f'{API}/employer/employees', json=WORKER | {'cnic': cnic, 'mobile': f'0300-555000{n}'}, headers=headers)
        assert r.status_code == 201, r.text
        out.append((ein, headers))
    return out


# ---------------------------------------------------------------- data scope
def test_directorate_staff_see_only_their_directorate(client, admin_headers, db):
    (ein1, _), (ein2, _) = _two_companies(client, admin_headers)
    assert ein1.startswith('100-') and ein2.startswith('201-')
    _staff(db, 'malir1', Role.DIRECTORATE, '100')
    me = _login(client, 'malir1')

    prof = client.get(f'{API}/admin/profile', headers=me).json()
    assert prof['role'] == 'directorate' and prof['directorate_code'] == '100' and prof['directorate_name'] == 'Malir Directorate'

    # establishments and workers
    employers = client.get(f'{API}/admin/employers', headers=me).json()
    assert [e['ein'] for e in employers] == [ein1]
    all_employers = client.get(f'{API}/admin/employers', headers=admin_headers).json()
    assert len(all_employers) == 2
    other = next(e for e in all_employers if e['ein'] == ein2)
    assert client.get(f'{API}/admin/employers/{other["id"]}', headers=me).status_code == 404
    workers = client.get(f'{API}/admin/employees', headers=me).json()
    assert workers['total'] == 1 and workers['items'][0]['employer_ein'] == ein1
    other_worker = next(w for w in client.get(f'{API}/admin/employees', headers=admin_headers).json()['items'] if w['employer_ein'] == ein2)
    assert client.get(f'{API}/admin/employees/{other_worker["id"]}', headers=me).status_code == 404
    assert client.post(f'{API}/admin/employees/{other_worker["id"]}/dependents', headers=me,
                       json={'name': 'X Y', 'relation': 'Son', 'source': 'Manual'}).status_code == 404

    # dashboard figures are the Directorate's own
    dash = client.get(f'{API}/admin/dashboard', headers=me).json()
    assert dash['employers_total'] == 1 and dash['employees_total'] == 1
    assert client.get(f'{API}/admin/dashboard', headers=admin_headers).json()['employers_total'] == 2

    # things only head office may use
    for path in ('/admin/partner-keys', '/admin/audit', '/admin/eligibility/42101-5550002-2'):
        assert client.get(f'{API}{path}', headers=me).status_code == 403
    assert client.get(f'{API}/super/overview', headers=me).status_code == 403


def test_directorate_staff_review_only_their_registrations(client, admin_headers, db):
    from tests.conftest import registration_payload

    for n, district in ((1, 'Malir'), (2, 'Hyderabad')):
        assert client.post(f'{API}/registrations', json=registration_payload(client, n, district=district)).status_code == 201
    _staff(db, 'malir1', Role.DIRECTORATE, '100')
    me = _login(client, 'malir1')

    mine = client.get(f'{API}/admin/applications', headers=me).json()
    assert mine['counts']['pending'] == 1 and len(mine['items']) == 1
    everything = client.get(f'{API}/admin/applications', headers=admin_headers).json()
    assert everything['counts']['pending'] == 2
    other_id = next(a['id'] for a in everything['items'] if a['id'] != mine['items'][0]['id'])
    # the other Directorate's application cannot be read, reviewed, sent back, rejected or approved
    assert client.get(f'{API}/admin/applications/{other_id}', headers=me).status_code == 404
    assert client.post(f'{API}/admin/applications/{other_id}/approve', headers=me).status_code == 404
    assert client.post(f'{API}/admin/applications/{other_id}/return', json={'reason': 'Please correct it'}, headers=me).status_code == 404
    assert client.post(f'{API}/admin/applications/{other_id}/reject', json={'reason': 'Not genuine at all'}, headers=me).status_code == 404
    assert client.get(f'{API}/admin/applications/{other_id}/documents/1', headers=me).status_code == 404
    # their own works as before
    own_id = mine['items'][0]['id']
    assert client.post(f'{API}/admin/applications/{own_id}/approve', headers=me).json()['status'] == 'approved'


def test_audits_and_change_requests_are_scoped(client, admin_headers, db):
    (ein1, h1), (ein2, h2) = _two_companies(client, admin_headers)
    _staff(db, 'malir1', Role.DIRECTORATE, '100')
    me = _login(client, 'malir1')
    # one request from each company
    for h in (h1, h2):
        r = client.post(f'{API}/employer/change-requests', headers=h, json={'field': 'contact_mobile', 'new_value': '0333-9998888', 'reason': 'New number'})
        assert r.status_code in (200, 201), r.text
    assert len(client.get(f'{API}/admin/change-requests', headers=admin_headers).json()) == 2
    mine = client.get(f'{API}/admin/change-requests', headers=me).json()
    assert len(mine) == 1
    other = next(r for r in client.get(f'{API}/admin/change-requests', headers=admin_headers).json() if r['id'] != mine[0]['id'])
    assert client.post(f'{API}/admin/change-requests/{other["id"]}/decision', json={'status': 'Approved', 'remarks': 'ok'}, headers=me).status_code == 404

    # annual audits: "open for every approved company" only reaches the caller's own Directorate
    r = client.post(f'{API}/admin/audits', json={'year': 2026, 'due_date': '2099-01-01'}, headers=me)
    assert r.status_code == 201 and r.json()['created'] == 1
    assert len(client.get(f'{API}/admin/audits', headers=admin_headers).json()) == 1
    assert len(client.get(f'{API}/admin/audits', headers=me).json()) == 1
    other_emp = next(e for e in client.get(f'{API}/admin/employers', headers=admin_headers).json() if e['ein'] == ein2)
    assert client.post(f'{API}/admin/audits', json={'year': 2026, 'due_date': '2099-01-01', 'employer_id': other_emp['id']}, headers=me).status_code == 400


def test_directorate_account_without_a_directorate_sees_nothing(client, admin_headers, db):
    _two_companies(client, admin_headers)
    from app.services.errors import ServiceError
    from app.services.scope import scope_of

    _staff(db, 'orphan', Role.DIRECTORATE, None)
    # such an account cannot sign in at all, and its scope fails closed (never "everything") even if a token existed
    assert client.post(f'{API}/admin/login', json={'username': 'orphan', 'password': PASSWORD}).status_code == 403
    try:
        scope_of(db.query(AdminUser).filter_by(username='orphan').one())
        raise AssertionError('scope_of must refuse a Directorate account without a Directorate')
    except ServiceError as e:
        assert e.status_code == 403


def test_inactive_directorate_locks_its_staff_out(client, admin_headers, db):
    _staff(db, 'super', Role.SUPER_ADMIN)
    _staff(db, 'malir1', Role.DIRECTORATE, '100')
    me = _login(client, 'malir1')
    sup = _login(client, 'super')
    assert client.put(f'{API}/super/directorates/100', json={'active': False}, headers=sup).json()['active'] is False
    assert client.get(f'{API}/admin/employers', headers=me).status_code == 401
    assert client.post(f'{API}/admin/login', json={'username': 'malir1', 'password': PASSWORD}).status_code == 403


def test_head_office_sees_everything_and_officer_cannot_issue_keys(client, admin_headers, db):
    _two_companies(client, admin_headers)
    _staff(db, 'officer1', Role.OFFICER)
    off = _login(client, 'officer1')
    assert len(client.get(f'{API}/admin/employers', headers=off).json()) == 2
    assert client.post(f'{API}/admin/partner-keys', json={'name': 'Test HMIS', 'kind': 'HMIS'}, headers=off).status_code == 403
    assert client.post(f'{API}/admin/partner-keys', json={'name': 'Test HMIS', 'kind': 'HMIS'}, headers=admin_headers).status_code == 201


# ---------------------------------------------------------------- super admin
def test_only_a_super_admin_reaches_the_super_admin_api(client, admin_headers, db):
    for path in ('/super/overview', '/super/directorates', '/super/staff'):
        assert client.get(f'{API}{path}', headers=admin_headers).status_code == 403  # a head-office admin is not a super admin
        assert client.get(f'{API}{path}').status_code == 401


def test_super_admin_manages_directorates(client, db):
    _staff(db, 'super', Role.SUPER_ADMIN)
    sup = _login(client, 'super')
    listed = client.get(f'{API}/super/directorates', headers=sup).json()
    assert {d['code'] for d in listed} >= {'100', '201'} and next(d for d in listed if d['code'] == '100')['districts'] == ['Malir']

    # create: a district belongs to one Directorate only; code and name are unique
    body = {'code': '300', 'name': 'Test Directorate', 'districts': ['Malir']}
    assert client.post(f'{API}/super/directorates', json=body, headers=sup).status_code == 409  # Malir is Directorate 100's
    assert client.post(f'{API}/super/directorates', json=body | {'districts': ['Nowhere']}, headers=sup).status_code == 400
    assert client.post(f'{API}/super/directorates', json=body | {'code': '100', 'districts': []}, headers=sup).status_code == 409
    assert client.post(f'{API}/super/directorates', json=body | {'code': '30'}, headers=sup).status_code == 422
    made = client.post(f'{API}/super/directorates', json=body | {'districts': []}, headers=sup)
    assert made.status_code == 201 and made.json()['code'] == '300' and made.json()['active'] is True

    # release Malir from 100 and give it to 300; rename
    assert client.put(f'{API}/super/directorates/100', json={'districts': []}, headers=sup).json()['districts'] == []
    moved = client.put(f'{API}/super/directorates/300', json={'name': 'Malir South', 'districts': ['Malir']}, headers=sup).json()
    assert moved['name'] == 'Malir South' and moved['districts'] == ['Malir']
    assert client.put(f'{API}/super/directorates/999', json={'name': 'Nothing here'}, headers=sup).status_code == 404

    ov = client.get(f'{API}/super/overview', headers=sup).json()
    assert ov['directorates'] == 11 and {r['code'] for r in ov['per_directorate']} >= {'100', '300'}


def test_super_admin_creates_staff_who_must_change_the_password(client, admin_headers, db):
    _staff(db, 'super', Role.SUPER_ADMIN)
    sup = _login(client, 'super')
    body = {'username': 'karachi.east1', 'full_name': 'Ayesha Khan', 'role': 'directorate', 'directorate_code': '103', 'email': 'ayesha@essi.example'}
    assert client.post(f'{API}/super/staff', json=body | {'directorate_code': None}, headers=sup).status_code == 400
    assert client.post(f'{API}/super/staff', json=body | {'role': 'super_admin'}, headers=sup).status_code == 400
    assert client.post(f'{API}/super/staff', json=body | {'directorate_code': '999'}, headers=sup).status_code == 400
    assert client.post(f'{API}/super/staff', json=body | {'username': 'Bad Name'}, headers=sup).status_code == 422
    assert client.post(f'{API}/super/staff', json=body | {'role': 'admin'}, headers=sup).status_code == 400  # only Directorate staff belong to one
    made = client.post(f'{API}/super/staff', json=body, headers=sup)
    assert made.status_code == 201
    temp = made.json()['temporary_password']
    assert made.json()['must_change_password'] is True and made.json()['directorate_name'] == 'SITE East Directorate'
    assert 'temporary_password' not in client.get(f'{API}/super/staff', headers=sup).json()[0]
    assert client.post(f'{API}/super/staff', json=body, headers=sup).status_code == 409  # username taken

    # first sign-in: only profile and change-password work until they choose their own password
    me = _login(client, 'karachi.east1', temp)
    assert client.get(f'{API}/admin/profile', headers=me).json()['must_change_password'] is True
    assert client.get(f'{API}/admin/employers', headers=me).status_code == 403
    assert client.post(f'{API}/admin/change-password', json={'current_password': 'wrong', 'new_password': 'Mine@2026x'}, headers=me).status_code == 400
    assert client.post(f'{API}/admin/change-password', json={'current_password': temp, 'new_password': 'weak'}, headers=me).status_code == 400
    changed = client.post(f'{API}/admin/change-password', json={'current_password': temp, 'new_password': 'Mine@2026x'}, headers=me)
    assert changed.status_code == 200
    me = {'Authorization': f'Bearer {changed.json()["access_token"]}'}  # the answer carries a fresh token
    assert client.get(f'{API}/admin/employers', headers=me).status_code == 200
    assert client.post(f'{API}/admin/login', json={'username': 'karachi.east1', 'password': temp}).status_code == 401

    # reset, deactivate, move
    sid = made.json()['id']
    reset = client.post(f'{API}/super/staff/{sid}/reset-password', headers=sup).json()
    assert reset['temporary_password'] != temp and reset['must_change_password'] is True
    assert client.put(f'{API}/super/staff/{sid}', json={'directorate_code': '104', 'full_name': 'Ayesha K.'}, headers=sup).json()['directorate_code'] == '104'
    assert client.put(f'{API}/super/staff/{sid}', json={'active': False}, headers=sup).json()['active'] is False
    assert client.post(f'{API}/admin/login', json={'username': 'karachi.east1', 'password': reset['temporary_password']}).status_code == 401
    # a super admin cannot be changed through the API, and cannot lock themselves out
    super_id = next(s['id'] for s in client.get(f'{API}/super/staff', headers=sup).json() if s['username'] == 'super')
    assert client.put(f'{API}/super/staff/{super_id}', json={'active': False}, headers=sup).status_code == 403
    assert client.post(f'{API}/super/staff/{super_id}/reset-password', headers=sup).status_code == 403
