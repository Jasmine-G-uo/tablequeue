-- Queue entries and per-day number counters. PRD §4.1, plan §2.2–2.3, AD-4.
CREATE TABLE queue_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  guest_id uuid NOT NULL REFERENCES users (id),
  party_size integer NOT NULL
    CONSTRAINT queue_entries_party_size_check CHECK (party_size BETWEEN 1 AND 20),
  service_day date NOT NULL,
  number integer NOT NULL,
  status text NOT NULL
    CONSTRAINT queue_entries_status_check
    CHECK (status IN ('waiting', 'called', 'seated', 'skipped', 'cancelled')),
  joined_at timestamptz NOT NULL,
  status_changed_at timestamptz NOT NULL,
  CONSTRAINT queue_entries_number_key UNIQUE (restaurant_id, service_day, number)
);

-- A guest holds at most one active (waiting or called) entry per restaurant and service day.
CREATE UNIQUE INDEX queue_entries_one_active_per_guest
  ON queue_entries (restaurant_id, guest_id, service_day)
  WHERE status IN ('waiting', 'called');

CREATE TABLE queue_counters (
  restaurant_id uuid NOT NULL,
  service_day date NOT NULL,
  last_number integer NOT NULL,
  CONSTRAINT queue_counters_pkey PRIMARY KEY (restaurant_id, service_day)
);
