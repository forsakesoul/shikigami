-- One row a day: its sums as JSON, such as {"computers": 12, "country:JP": 4}. See worker.ts.
create table if not exists days(day text primary key, n text not null) without rowid;
