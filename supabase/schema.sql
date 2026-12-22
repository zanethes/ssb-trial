-- SSB MOBILE: skema Supabase (Postgres). Jalankan SEKALI di SQL Editor (aman diulang).
-- Nama kolom sama dengan Spreadsheet lama. Kolom "_seq" menjaga urutan sisip baris seperti di Spreadsheet.

create table if not exists public."Users" (
  "id" text primary key,
  "username" text,
  "salt" text,
  "hash" text,
  "role" text,
  "active" boolean default false,
  "createdAt" text,
  "name" text,
  "roles" text,
  "email" text,
  "phone" text,
  "photoFileId" text,
  "emailVerified" boolean default false,
  "_seq" bigserial
);
create index if not exists "Users_seq" on public."Users" ("_seq");
alter table public."Users" enable row level security;

create table if not exists public."Employees" (
  "employeeId" text primary key,
  "nik" text,
  "name" text,
  "position" text,
  "department" text,
  "phone" text,
  "workLocationId" text,
  "startDate" text,
  "status" text,
  "basicSalaryOverride" double precision,
  "fixedAllowanceOverride" double precision,
  "createdAt" text,
  "updatedAt" text,
  "shiftId" text,
  "email" text,
  "photoFileId" text,
  "emailVerified" boolean default false,
  "_seq" bigserial
);
create index if not exists "Employees_seq" on public."Employees" ("_seq");
alter table public."Employees" enable row level security;

create table if not exists public."Shifts" (
  "id" text primary key,
  "name" text,
  "startTime" text,
  "endTime" text,
  "positions" text,
  "active" boolean default false,
  "createdAt" text,
  "freeChoice" boolean default false,
  "_seq" bigserial
);
create index if not exists "Shifts_seq" on public."Shifts" ("_seq");
alter table public."Shifts" enable row level security;

create table if not exists public."Locations" (
  "id" text primary key,
  "name" text,
  "address" text,
  "latitude" double precision,
  "longitude" double precision,
  "radiusMeters" double precision,
  "active" boolean default false,
  "_seq" bigserial
);
create index if not exists "Locations_seq" on public."Locations" ("_seq");
alter table public."Locations" enable row level security;

create table if not exists public."Holidays" (
  "date" text primary key,
  "name" text,
  "_seq" bigserial
);
create index if not exists "Holidays_seq" on public."Holidays" ("_seq");
alter table public."Holidays" enable row level security;

create table if not exists public."Grades" (
  "id" text primary key,
  "workLocationId" text,
  "position" text,
  "basicSalary" double precision,
  "fixedAllowance" double precision,
  "_seq" bigserial
);
create index if not exists "Grades_seq" on public."Grades" ("_seq");
alter table public."Grades" enable row level security;

create table if not exists public."Adjustments" (
  "id" text primary key,
  "employeeId" text,
  "periodStart" text,
  "periodEnd" text,
  "type" text,
  "description" text,
  "amount" double precision,
  "createdAt" text,
  "_seq" bigserial
);
create index if not exists "Adjustments_seq" on public."Adjustments" ("_seq");
alter table public."Adjustments" enable row level security;

create table if not exists public."Koperasi" (
  "id" text primary key,
  "employeeId" text,
  "employeeName" text,
  "periodStart" text,
  "periodEnd" text,
  "amount" double precision,
  "note" text,
  "importedAt" text,
  "importedBy" text,
  "kind" text,
  "_seq" bigserial
);
create index if not exists "Koperasi_seq" on public."Koperasi" ("_seq");
alter table public."Koperasi" enable row level security;

create table if not exists public."Payrolls" (
  "id" text primary key,
  "employeeId" text,
  "employeeName" text,
  "position" text,
  "department" text,
  "workLocationName" text,
  "periodStart" text,
  "periodEnd" text,
  "basicSalary" double precision,
  "fixedAllowance" double precision,
  "overtimeHours" double precision,
  "hourlyRate" double precision,
  "overtimePay" double precision,
  "manualAllowanceTotal" double precision,
  "manualDeductionTotal" double precision,
  "grossPay" double precision,
  "bpjsKesehatan" double precision,
  "bpjsKetenagakerjaan" double precision,
  "pph21" double precision,
  "totalDeduction" double precision,
  "netPay" double precision,
  "generatedAt" text,
  "overtimeWeightedHours" double precision,
  "absentDays" double precision,
  "absenceDeduction" double precision,
  "workingDaysTotal" double precision,
  "koperasiDeduction" double precision,
  "payDate" text,
  "jhtDeduction" double precision,
  "jpDeduction" double precision,
  "simpananWajib" double precision,
  "waserdaDeduction" double precision,
  "pinjamanDeduction" double precision,
  "lateDeduction" double precision,
  "lateT1" double precision,
  "lateT2" double precision,
  "lateT3" double precision,
  "noAbsen" double precision,
  "iuranLainnya" double precision,
  "_seq" bigserial
);
create index if not exists "Payrolls_seq" on public."Payrolls" ("_seq");
alter table public."Payrolls" enable row level security;

create table if not exists public."Attendance" (
  "id" text primary key,
  "employeeId" text,
  "date" text,
  "checkInTime" text,
  "checkInLat" double precision,
  "checkInLng" double precision,
  "checkInAccuracy" double precision,
  "checkInLocationName" text,
  "checkInDistance" double precision,
  "checkInSelfieId" text,
  "checkOutTime" text,
  "checkOutLat" double precision,
  "checkOutLng" double precision,
  "checkOutAccuracy" double precision,
  "checkOutLocationName" text,
  "checkOutDistance" double precision,
  "checkOutSelfieId" text,
  "status" text,
  "isLate" boolean default false,
  "lateMinutes" double precision,
  "workHours" double precision,
  "notes" text,
  "isVoid" boolean default false,
  "voidReason" text,
  "voidedAt" text,
  "voidedBy" text,
  "createdAt" text,
  "shiftId" text,
  "shiftName" text,
  "shiftStart" text,
  "shiftEnd" text,
  "checkInOver" double precision,
  "checkOutOver" double precision,
  "lateWaived" boolean default false,
  "lateOriginalMinutes" double precision,
  "_seq" bigserial
);
create index if not exists "Attendance_seq" on public."Attendance" ("_seq");
alter table public."Attendance" enable row level security;

create table if not exists public."Leaves" (
  "id" text primary key,
  "employeeId" text,
  "date" text,
  "type" text,
  "reason" text,
  "createdAt" text,
  "createdBy" text,
  "isVoid" boolean default false,
  "voidReason" text,
  "voidedAt" text,
  "batchId" text,
  "_seq" bigserial
);
create index if not exists "Leaves_seq" on public."Leaves" ("_seq");
alter table public."Leaves" enable row level security;

create table if not exists public."Overtime" (
  "id" text primary key,
  "employeeId" text,
  "date" text,
  "startTime" text,
  "endTime" text,
  "durationMinutes" double precision,
  "durationHours" double precision,
  "description" text,
  "status" text,
  "splFileId" text,
  "splOriginalName" text,
  "splMimeType" text,
  "splFileSize" double precision,
  "isVoid" boolean default false,
  "voidReason" text,
  "voidedAt" text,
  "voidedBy" text,
  "createdAt" text,
  "lateSpl" boolean default false,
  "splDeadline" text,
  "decisionBy" text,
  "decisionAt" text,
  "decisionNote" text,
  "requestedMinutes" double precision,
  "requestedHours" double precision,
  "isDouble" boolean default false,
  "splAiLevel" text,
  "splAiNote" text,
  "splAiData" text,
  "_seq" bigserial
);
create index if not exists "Overtime_seq" on public."Overtime" ("_seq");
alter table public."Overtime" enable row level security;

create table if not exists public."Corrections" (
  "id" text primary key,
  "attendanceId" text,
  "correctedBy" text,
  "original" text,
  "corrected" text,
  "reason" text,
  "createdAt" text,
  "_seq" bigserial
);
create index if not exists "Corrections_seq" on public."Corrections" ("_seq");
alter table public."Corrections" enable row level security;

create table if not exists public."Settings" (
  "key" text primary key,
  "value" text,
  "_seq" bigserial
);
create index if not exists "Settings_seq" on public."Settings" ("_seq");
alter table public."Settings" enable row level security;

create table if not exists public."AuditLog" (
  "id" text primary key,
  "createdAt" text,
  "userName" text,
  "role" text,
  "action" text,
  "entityType" text,
  "entityId" text,
  "details" text,
  "_seq" bigserial
);
create index if not exists "AuditLog_seq" on public."AuditLog" ("_seq");
alter table public."AuditLog" enable row level security;

create table if not exists public."IzinOverrides" (
  "id" text primary key,
  "employeeId" text,
  "periodStart" text,
  "periodEnd" text,
  "days" double precision,
  "updatedBy" text,
  "updatedAt" text,
  "_seq" bigserial
);
create index if not exists "IzinOverrides_seq" on public."IzinOverrides" ("_seq");
alter table public."IzinOverrides" enable row level security;

-- Tabel pendukung server (pengganti Script Properties, Cache, Lock, dan Drive)
create table if not exists public."Props" ("key" text primary key, "value" text);
create table if not exists public."Cache" ("key" text primary key, "value" text, "expires" bigint);
create table if not exists public."Locks" ("name" text primary key, "until" bigint, "owner" text);
create table if not exists public."Files" ("id" text primary key, "name" text, "mime" text, "size" double precision, "createdAt" text);
alter table public."Props" enable row level security;
alter table public."Cache" enable row level security;
alter table public."Locks" enable row level security;
alter table public."Files" enable row level security;

-- Indeks agar rekap dan payroll tetap cepat (pembandingan teks memakai urutan "C" agar tanggal ISO selalu benar)
create index if not exists att_emp on public."Attendance" ("employeeId");
create index if not exists att_date on public."Attendance" (("date" collate "C"));
create index if not exists ot_emp on public."Overtime" ("employeeId");
create index if not exists ot_date on public."Overtime" (("date" collate "C"));
create index if not exists lv_emp on public."Leaves" ("employeeId");
create index if not exists lv_date on public."Leaves" (("date" collate "C"));
create index if not exists pay_period on public."Payrolls" ("periodStart");
create index if not exists kop_period on public."Koperasi" ("periodStart");
create index if not exists adj_period on public."Adjustments" ("periodStart");
create index if not exists izo_period on public."IzinOverrides" ("periodStart");
create index if not exists usr_name on public."Users" ((upper("username")));

-- RLS aktif tanpa policy = data tidak bisa dibaca dari browser (anon key); hanya server (service_role) yang bisa mengakses.
