"""Staff account safety: sign-in lock, forgot password, signing out other sessions, own profile, super admin helpers, first accounts from .env."""
import time

from app.core.config import get_settings
from app.core.roles import Role
from app.core.security import hash_password
from app.models import AdminUser
from tests.conftest import API, last_code

PASSWORD = 'Staff@2026'


def _staff(db, username, role=Role.DIRECTORATE, directorate_code='100', email=None, **kw):
    db.add(AdminUser(username=username, full_name=username.title(), role=role, directorate_code=directorate_code if role == Role.DIRECTORATE else None,
                     active=True, password_hash=hash_password(PASSWORD), email=email, **kw))
    db.commit()


def _login(client, username, password=PASSWORD):
    return client.post(f'{API}/admin/login', json={'username': username, 'password': password})


def _headers(response):
    assert response.status_code == 200, response.text
    return {'Authorization': f'Bearer {response.json()["access_token"]}'}


# ---------------------------------------------------------------- sign-in lock
def test_wrong_passwords_lock_the_account_for_a_while(client, db):
    _staff(db, 'malir1', email='malir1@essi.example')
    limit = get_settings().max_login_attempts
    for i in range(limit - 1):
        r = _login(client, 'malir1', 'wrong')
        assert r.status_code == 401 and 'remaining' in r.json()['detail']
    locked = _login(client, 'malir1', 'wrong')
    assert locked.status_code == 429
    # even the right password is refused while locked
    assert _login(client, 'malir1').status_code == 429
    # an unknown user gets the plain message (nothing to lock)
    assert _login(client, 'nobody', 'x').status_code == 401


def test_super_admin_can_unlock(client, db):
    _staff(db, 'super', Role.SUPER_ADMIN, None, email='boss@essi.example')
    _staff(db, 'malir1', email='malir1@essi.example')
    for _ in range(get_settings().max_login_attempts):
        _login(client, 'malir1', 'wrong')
    assert _login(client, 'malir1').status_code == 429
    sup = _headers(_login(client, 'super'))
    row = next(s for s in client.get(f'{API}/super/staff', headers=sup).json() if s['username'] == 'malir1')
    assert row['locked'] is True
    assert client.post(f'{API}/super/staff/{row["id"]}/unlock', headers=sup).json()['locked'] is False
    assert _login(client, 'malir1').status_code == 200


def test_sign_in_records_last_login(client, db):
    _staff(db, 'malir1', email='malir1@essi.example')
    me = _headers(_login(client, 'malir1'))
    assert client.get(f'{API}/admin/profile', headers=me).json()['last_login_at'] is not None


# ---------------------------------------------------------------- forgot password
def test_forgot_password_with_a_code(client, db):
    _staff(db, 'malir1', email='malir1@essi.example')
    # the answer is the same for a known and an unknown username (nothing is revealed)
    known = client.post(f'{API}/admin/password-reset/request', json={'username': 'malir1'})
    unknown = client.post(f'{API}/admin/password-reset/request', json={'username': 'nobody'})
    assert known.status_code == unknown.status_code == 200 and known.json() == unknown.json()

    code = last_code(client, 'malir1@essi.example')
    # a weak password does not use up the code; a wrong code is refused
    assert client.post(f'{API}/admin/password-reset/confirm', json={'username': 'malir1', 'code': code, 'new_password': 'weak'}).status_code == 400
    assert client.post(f'{API}/admin/password-reset/confirm', json={'username': 'malir1', 'code': '000000', 'new_password': 'Fresh@2026x'}).status_code == 400
    ok = client.post(f'{API}/admin/password-reset/confirm', json={'username': 'malir1', 'code': code, 'new_password': 'Fresh@2026x'})
    assert ok.status_code == 200, ok.text
    # the code works once
    assert client.post(f'{API}/admin/password-reset/confirm', json={'username': 'malir1', 'code': code, 'new_password': 'Other@2026x'}).status_code == 400
    assert _login(client, 'malir1').status_code == 401
    assert _login(client, 'malir1', 'Fresh@2026x').status_code == 200


def test_guessing_reset_codes_locks_the_account_and_kills_the_code(client, db):
    _staff(db, 'malir1', email='malir1@essi.example')
    client.post(f'{API}/admin/password-reset/request', json={'username': 'malir1'})
    code = last_code(client, 'malir1@essi.example')
    body = {'username': 'malir1', 'new_password': 'Fresh@2026x'}
    for _ in range(get_settings().max_login_attempts):
        client.post(f'{API}/admin/password-reset/confirm', json=body | {'code': '000000'})
    # locked, and the real code no longer works either
    assert client.post(f'{API}/admin/password-reset/confirm', json=body | {'code': code}).status_code == 429


def test_account_without_contact_details_cannot_self_reset(client, db):
    _staff(db, 'malir1', email=None)
    assert client.post(f'{API}/admin/password-reset/request', json={'username': 'malir1'}).status_code == 200
    assert client.get(f'{API}/demo/outbox', params={'q': 'malir1'}).json() == []


# ---------------------------------------------------------------- password changes sign the account out elsewhere
def test_changed_password_signs_out_other_sessions_but_not_this_one(client, db):
    _staff(db, 'malir1', email='malir1@essi.example')
    old = _headers(_login(client, 'malir1'))
    assert client.get(f'{API}/admin/employers', headers=old).status_code == 200
    time.sleep(1.1)  # token times are whole seconds
    changed = client.post(f'{API}/admin/change-password', json={'current_password': PASSWORD, 'new_password': 'Fresh@2026x'}, headers=old)
    assert changed.status_code == 200
    fresh = {'Authorization': f'Bearer {changed.json()["access_token"]}'}
    assert client.get(f'{API}/admin/employers', headers=fresh).status_code == 200  # this session carries on
    assert client.get(f'{API}/admin/employers', headers=old).status_code == 401  # every other one is signed out


def test_reset_by_super_admin_signs_the_person_out(client, db):
    _staff(db, 'super', Role.SUPER_ADMIN, None, email='boss@essi.example')
    _staff(db, 'malir1', email='malir1@essi.example')
    victim = _headers(_login(client, 'malir1'))
    sup = _headers(_login(client, 'super'))
    sid = next(s['id'] for s in client.get(f'{API}/super/staff', headers=sup).json() if s['username'] == 'malir1')
    time.sleep(1.1)
    assert client.post(f'{API}/super/staff/{sid}/reset-password', headers=sup).status_code == 200
    assert client.get(f'{API}/admin/employers', headers=victim).status_code == 401


# ---------------------------------------------------------------- own profile
def test_staff_manage_their_own_contact_details(client, db):
    _staff(db, 'malir1', email='malir1@essi.example')
    _staff(db, 'malir2', email='malir2@essi.example')
    me = _headers(_login(client, 'malir1'))
    url = f'{API}/admin/profile'
    assert client.put(url, json={'current_password': 'wrong', 'mobile': '0300-1234567'}, headers=me).status_code == 400
    ok = client.put(url, json={'current_password': PASSWORD, 'mobile': '0300-1234567', 'full_name': 'Malir One', 'email': 'new.malir1@essi.example'}, headers=me)
    assert ok.status_code == 200, ok.text
    assert ok.json()['name'] == 'Malir One' and ok.json()['email'] == 'new.malir1@essi.example' and ok.json()['mobile']
    # another account's e-mail cannot be taken; bad numbers are refused
    assert client.put(url, json={'current_password': PASSWORD, 'email': 'malir2@essi.example'}, headers=me).status_code == 409
    assert client.put(url, json={'current_password': PASSWORD, 'mobile': '123'}, headers=me).status_code == 400
    # the reset code now goes to the new address
    client.post(f'{API}/admin/password-reset/request', json={'username': 'malir1'})
    assert last_code(client, 'new.malir1@essi.example')


def test_super_admin_must_give_an_email_and_it_is_unique(client, db):
    _staff(db, 'super', Role.SUPER_ADMIN, None, email='boss@essi.example')
    sup = _headers(_login(client, 'super'))
    body = {'username': 'karachi.east1', 'full_name': 'Ayesha Khan', 'role': 'directorate', 'directorate_code': '103'}
    assert client.post(f'{API}/super/staff', json=body, headers=sup).status_code == 422  # e-mail missing
    assert client.post(f'{API}/super/staff', json=body | {'email': 'not-an-email'}, headers=sup).status_code == 422
    made = client.post(f'{API}/super/staff', json=body | {'email': 'ayesha@essi.example', 'mobile': '0300-1234567'}, headers=sup)
    assert made.status_code == 201 and made.json()['email'] == 'ayesha@essi.example' and made.json()['mobile']
    assert client.post(f'{API}/super/staff', json=body | {'username': 'other.one', 'email': 'AYESHA@essi.example'}, headers=sup).status_code == 409
    sid = made.json()['id']
    assert client.put(f'{API}/super/staff/{sid}', json={'email': 'ayesha.k@essi.example'}, headers=sup).json()['email'] == 'ayesha.k@essi.example'


# ---------------------------------------------------------------- first accounts from .env
def test_super_admin_is_created_from_env_when_none_exists(db, monkeypatch):
    from app.create_admin import ensure_first_admin

    s = get_settings()
    monkeypatch.setattr(s, 'super_admin_username', 'boss')
    monkeypatch.setattr(s, 'super_admin_password', 'Boss@2026x')
    monkeypatch.setattr(s, 'super_admin_email', 'Boss@essi.example')
    assert 'Created super admin "boss"' in (ensure_first_admin() or '')
    boss = db.query(AdminUser).filter_by(username='boss').one()
    assert boss.role == Role.SUPER_ADMIN and boss.must_change_password is True and boss.email == 'boss@essi.example'
    assert ensure_first_admin() is None  # once one exists, nothing more is created
    # a weak password and a taken username are reported, not used
    db.delete(boss)
    db.commit()
    monkeypatch.setattr(s, 'super_admin_password', 'weak')
    assert 'not used' in (ensure_first_admin() or '')
    monkeypatch.setattr(s, 'super_admin_password', 'Boss@2026x')
    monkeypatch.setattr(s, 'super_admin_username', 'admin')  # the test database already has an account called admin
    assert 'already used' in (ensure_first_admin() or '')
