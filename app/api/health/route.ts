import { sql } from 'drizzle-orm';
import { connection, NextResponse } from 'next/server';
import { db } from '@/db';

export async function GET() {
  await connection();
  try {
    await db.execute(sql`select 1`);
    return NextResponse.json({ status: 'ok', database: 'connected' });
  } catch {
    return NextResponse.json({ status: 'error', database: 'disconnected' }, { status: 503 });
  }
}
