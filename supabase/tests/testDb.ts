import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';

/**
 * 저장소의 schema.sql과 마이그레이션을 그대로 실행한 메모리 Postgres. 운영 DB에는 연결하지 않는다.
 * 2027-01-01에 운영과 비교해 함수·트리거·정책·열·제약·권한이 모두 같았다(쓰지 않는 alerts, notification_logs 표만 운영에 더 있다).
 * 운영이 PostgreSQL 17이라 PGlite도 17을 쓰는 0.3.x로 고정한다(0.6.x는 19).
 * 연결이 하나뿐이라 두 사람이 동시에 실행하는 상황은 시험할 수 없다.
 */

const SUPABASE_DIR = path.resolve(__dirname, '..');

/** schema.sql에 이미 들어 있어 다시 실행하면 겹치는 초기 마이그레이션. 여기에 새 파일을 추가하지 않는다. */
const IN_BASE_SCHEMA = new Set([
  '20250201000001_add_favorites.sql',
  '20260207020328_add_feedback.sql',
  '20260211155922_add_reservation_snapshots.sql',
  '20260216030056_add_site_visits.sql',
  '20260216054643_add_popular_courts_cache.sql',
  '20260218100001_add_player_profiles.sql',
  '20260218100002_add_game_records.sql',
]);

/** 이 날짜 뒤에 만든 표는 GRANT를 직접 써야 Data API에서 보인다(CLAUDE.md의 GRANT convention). */
const NO_DEFAULT_TABLE_GRANTS_FROM = '20261030';

/** Supabase가 미리 만들어 두는 역할과 auth·storage 중 마이그레이션이 쓰는 부분 */
const PLATFORM = `
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema auth;
  create schema storage;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.role() returns text language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid, bucket_id text, name text, owner uuid);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql
    as $$ select string_to_array(name, '/') $$;
  grant usage on schema auth, public, storage to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

/** 앱이 올린 후기 사진의 주소(lib/imageUtils.ts). 마이그레이션의 reviews_images_own_uploads와 같은 저장소다. */
export const reviewImageUrl = (userId: string, file = '1767193200000-court.webp') =>
  `https://fwckcxjfhxadlyxottni.supabase.co/storage/v1/object/public/review-images/${userId}/${file}`;

type Row = Record<string, unknown>;
type Role = 'anon' | 'authenticated' | 'service_role';

export async function createTestDb(): Promise<PGlite> {
  const db = new PGlite({ extensions: { 'uuid-ossp': uuid_ossp } });
  await db.exec(PLATFORM);
  await db.exec(readFileSync(path.join(SUPABASE_DIR, 'schema.sql'), 'utf8'));

  let defaultGrants = true;
  for (const file of readdirSync(path.join(SUPABASE_DIR, 'migrations')).sort()) {
    if (!file.endsWith('.sql') || IN_BASE_SCHEMA.has(file)) continue;
    if (defaultGrants && file >= NO_DEFAULT_TABLE_GRANTS_FROM) {
      await db.exec('alter default privileges in schema public revoke all on tables from anon, authenticated, service_role');
      defaultGrants = false;
    }
    try {
      await db.exec(readFileSync(path.join(SUPABASE_DIR, 'migrations', file), 'utf8'));
    } catch (error) {
      throw new Error(`${file}: ${(error as Error).message}`);
    }
  }
  return db;
}

/** 파일마다 DB를 하나 만들고, 테스트가 끝날 때마다 바뀐 내용을 되돌린다. */
export function setupTestDb() {
  let db: PGlite;
  beforeAll(async () => { db = await createTestDb(); }, 60_000);
  afterAll(async () => { await db?.close(); });
  beforeEach(async () => { await db.exec('begin'); });
  afterEach(async () => { await db.exec('rollback'); });

  async function run<T extends Row>(role: Role | null, userId: string | null, sql: string, params: unknown[]): Promise<T[]> {
    await db.exec('savepoint step');
    try {
      await db.query(
        `select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true)`,
        [userId ?? '', role ?? ''],
      );
      if (role) await db.exec(`set local role ${role}`);
      const { rows } = await db.query<T>(sql, params);
      await db.exec('reset role; release savepoint step');
      return rows;
    } catch (error) {
      await db.exec('rollback to savepoint step; release savepoint step');
      throw error;
    }
  }

  return {
    /** 관리자. 준비와 확인에만 쓴다. */
    admin: <T extends Row = Row>(sql: string, params: unknown[] = []) => run<T>(null, null, sql, params),
    /** 로그인한 회원이 Data API로 직접 부를 때와 같은 권한 */
    as: <T extends Row = Row>(userId: string, sql: string, params: unknown[] = []) => run<T>('authenticated', userId, sql, params),
    anon: <T extends Row = Row>(sql: string, params: unknown[] = []) => run<T>('anon', null, sql, params),
    service: <T extends Row = Row>(sql: string, params: unknown[] = []) => run<T>('service_role', null, sql, params),
    /** 가입한 회원을 만든다. nickname이 null이면 아직 닉네임을 정하지 않은 회원이다. */
    async member(nickname: string | null): Promise<string> {
      const id = crypto.randomUUID();
      await run(null, null, 'insert into auth.users (id, email) values ($1, $2)', [id, `${id}@example.com`]);
      await run(null, null, 'update public.users set nickname = $2 where id = $1', [id, nickname]);
      return id;
    },
  };
}
