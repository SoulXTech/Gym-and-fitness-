CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS gym_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  gym_name TEXT NOT NULL DEFAULT 'IronDesk Gym',
  tagline TEXT NOT NULL DEFAULT 'Coached strength training, friendly people and a front door that opens with a tap.',
  address TEXT NOT NULL DEFAULT '42 Barbell Lane, Indiranagar, Bengaluru 560038',
  phone TEXT NOT NULL DEFAULT '+91 98450 12345',
  weekday_hours TEXT NOT NULL DEFAULT '5:30 am – 10 pm',
  sunday_hours TEXT NOT NULL DEFAULT '7 am – 12 noon',
  trial_days INTEGER NOT NULL DEFAULT 3,
  access_rule TEXT NOT NULL DEFAULT 'block_expired' CHECK (access_rule IN ('block_expired', 'warn_only', 'grace_3d')),
  face_liveness_required BOOLEAN NOT NULL DEFAULT true,
  face_min_confidence NUMERIC(4,3) NOT NULL DEFAULT 0.820,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS plans (
  id SERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  price_inr INTEGER NOT NULL CHECK (price_inr >= 0),
  billing_label TEXT NOT NULL,
  duration_days INTEGER NOT NULL CHECK (duration_days > 0),
  pt_sessions_included INTEGER NOT NULL DEFAULT 0 CHECK (pt_sessions_included >= 0),
  freeze_days_allowed INTEGER NOT NULL DEFAULT 0 CHECK (freeze_days_allowed >= 0),
  features TEXT[] NOT NULL DEFAULT '{}',
  card_theme TEXT NOT NULL DEFAULT 'white' CHECK (card_theme IN ('white', 'tangerine', 'violet')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'front_desk', 'trainer', 'member')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS staff_permissions (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  can_register_members BOOLEAN NOT NULL DEFAULT false,
  can_log_payments BOOLEAN NOT NULL DEFAULT false,
  can_freeze_renew BOOLEAN NOT NULL DEFAULT false,
  can_enroll_hardware BOOLEAN NOT NULL DEFAULT false,
  can_manage_trials BOOLEAN NOT NULL DEFAULT false,
  can_override_access BOOLEAN NOT NULL DEFAULT false,
  can_manage_plans BOOLEAN NOT NULL DEFAULT false,
  can_manage_staff BOOLEAN NOT NULL DEFAULT false,
  specialty TEXT,
  shift_label TEXT
);

CREATE TABLE IF NOT EXISTS member_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  age INTEGER,
  goal TEXT NOT NULL DEFAULT 'Strength',
  assigned_trainer_id UUID REFERENCES users(id) ON DELETE SET NULL,
  plan_id INTEGER REFERENCES plans(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'frozen', 'expired')),
  starts_at DATE NOT NULL DEFAULT CURRENT_DATE,
  expires_at DATE NOT NULL,
  frozen_until DATE,
  freeze_days_used INTEGER NOT NULL DEFAULT 0,
  pt_sessions_total INTEGER NOT NULL DEFAULT 0,
  pt_sessions_used INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hardware_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  device_type TEXT NOT NULL CHECK (device_type IN ('web_nfc', 'usb_hid', 'network_reader', 'face_kiosk')),
  location TEXT NOT NULL,
  endpoint_or_port TEXT,
  api_key_hash TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_heartbeat_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS nfc_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  card_uid TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL DEFAULT 'Primary card',
  reader_type TEXT NOT NULL DEFAULT 'simulator' CHECK (reader_type IN ('web_nfc', 'usb_hid', 'network_reader', 'simulator')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  enrolled_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS biometric_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  consent_given BOOLEAN NOT NULL DEFAULT false,
  consent_at TIMESTAMPTZ,
  consent_version TEXT NOT NULL DEFAULT 'v1-2026',
  encrypted_template TEXT NOT NULL,
  liveness_verified BOOLEAN NOT NULL DEFAULT false,
  enrolled_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS face_liveness_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_type TEXT NOT NULL CHECK (challenge_type IN ('turn_left', 'blink_twice', 'nod')),
  nonce TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS attendance_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_role TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out', 'denied')),
  method TEXT NOT NULL CHECK (method IN ('nfc', 'face', 'password', 'desk')),
  device_id UUID REFERENCES hardware_devices(id) ON DELETE SET NULL,
  denial_reason TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS access_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  alert_type TEXT NOT NULL DEFAULT 'expired_plan',
  message TEXT NOT NULL,
  is_resolved BOOLEAN NOT NULL DEFAULT false,
  resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number TEXT UNIQUE NOT NULL,
  member_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id INTEGER REFERENCES plans(id) ON DELETE SET NULL,
  amount_inr INTEGER NOT NULL CHECK (amount_inr >= 0),
  method TEXT NOT NULL CHECK (method IN ('UPI', 'Cash', 'Card')),
  status TEXT NOT NULL CHECK (status IN ('paid', 'due')),
  paid_at TIMESTAMPTZ,
  due_date DATE,
  notes TEXT,
  recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS training_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trainer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scheduled_for TIMESTAMPTZ NOT NULL,
  title TEXT NOT NULL DEFAULT 'Strength & Conditioning',
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'done', 'missed', 'cancelled')),
  workout_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  interest TEXT NOT NULL DEFAULT 'Free trial',
  source TEXT NOT NULL DEFAULT 'website' CHECK (source IN ('website', 'walk_in')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'trial_active', 'contacted', 'converted', 'closed')),
  trial_pass_code TEXT,
  trial_day INTEGER NOT NULL DEFAULT 0,
  trial_expires_at DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attendance_recorded_at ON attendance_logs (recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_user ON attendance_logs (user_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_member ON payments (member_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments (status);
CREATE INDEX IF NOT EXISTS idx_sessions_trainer ON training_sessions (trainer_id, scheduled_for);
CREATE INDEX IF NOT EXISTS idx_member_expires ON member_profiles (expires_at);
CREATE INDEX IF NOT EXISTS idx_alerts_open ON access_alerts (is_resolved, created_at DESC);
