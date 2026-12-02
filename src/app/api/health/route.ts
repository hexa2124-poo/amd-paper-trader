import { NextResponse } from 'next/server';
import { getProviderHealthReport } from '@/lib/data/router';

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      timestamp: Date.now(),
      providers: getProviderHealthReport(),
      phase2PushEnabled: process.env.NEXT_PUBLIC_ENABLE_PHASE2_PUSH === 'true',
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}

