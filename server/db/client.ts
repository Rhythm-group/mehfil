/**
 * Database Client Abstraction
 *
 * Provides a unified access layer that can be connected to
 * Neon / Supabase / Prisma / Drizzle / Redis.
 */

export interface DbConfig {
  connectionString?: string;
  isServerless?: boolean;
}

export class DatabaseClient {
  private static instance: DatabaseClient;
  private connected: boolean = false;

  private constructor() {}

  public static getInstance(): DatabaseClient {
    if (!DatabaseClient.instance) {
      DatabaseClient.instance = new DatabaseClient();
    }
    return DatabaseClient.instance;
  }

  public async connect(): Promise<void> {
    // Teammates can initialize PrismaClient or Drizzle pool here
    this.connected = true;
  }

  public isReady(): boolean {
    return this.connected;
  }
}

export const db = DatabaseClient.getInstance();
