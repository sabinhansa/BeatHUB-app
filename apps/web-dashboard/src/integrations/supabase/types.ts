export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      artist_waitlist: {
        Row: {
          artist_name: string;
          buys_beats: boolean | null;
          contacted_at: string | null;
          created_at: string;
          current_platforms: string | null;
          email: string;
          genre: string | null;
          id: string;
          location: string | null;
          music_links: string | null;
          name: string;
          notes: string | null;
          status: string;
          wants_beta: boolean | null;
        };
        Insert: {
          artist_name: string;
          buys_beats?: boolean | null;
          contacted_at?: string | null;
          created_at?: string;
          current_platforms?: string | null;
          email: string;
          genre?: string | null;
          id?: string;
          location?: string | null;
          music_links?: string | null;
          name: string;
          notes?: string | null;
          status?: string;
          wants_beta?: boolean | null;
        };
        Update: {
          artist_name?: string;
          buys_beats?: boolean | null;
          contacted_at?: string | null;
          created_at?: string;
          current_platforms?: string | null;
          email?: string;
          genre?: string | null;
          id?: string;
          location?: string | null;
          music_links?: string | null;
          name?: string;
          notes?: string | null;
          status?: string;
          wants_beta?: boolean | null;
        };
        Relationships: [];
      };
      beat_saves: {
        Row: {
          beat_id: string;
          created_at: string | null;
          user_id: string;
        };
        Insert: {
          beat_id: string;
          created_at?: string | null;
          user_id: string;
        };
        Update: {
          beat_id?: string;
          created_at?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "beat_saves_beat_id_fkey";
            columns: ["beat_id"];
            isOneToOne: false;
            referencedRelation: "beats";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "beat_saves_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      beats: {
        Row: {
          bpm: number | null;
          cover_url: string | null;
          created_at: string | null;
          description: string | null;
          genre: string | null;
          id: string;
          license_type: string | null;
          mood: string | null;
          musical_key: string | null;
          original_url: string | null;
          preview_url: string | null;
          price_cents: number | null;
          producer_id: string | null;
          status: string | null;
          tags: string[] | null;
          title: string;
        };
        Insert: {
          bpm?: number | null;
          cover_url?: string | null;
          created_at?: string | null;
          description?: string | null;
          genre?: string | null;
          id?: string;
          license_type?: string | null;
          mood?: string | null;
          musical_key?: string | null;
          original_url?: string | null;
          preview_url?: string | null;
          price_cents?: number | null;
          producer_id?: string | null;
          status?: string | null;
          tags?: string[] | null;
          title: string;
        };
        Update: {
          bpm?: number | null;
          cover_url?: string | null;
          created_at?: string | null;
          description?: string | null;
          genre?: string | null;
          id?: string;
          license_type?: string | null;
          mood?: string | null;
          musical_key?: string | null;
          original_url?: string | null;
          preview_url?: string | null;
          price_cents?: number | null;
          producer_id?: string | null;
          status?: string | null;
          tags?: string[] | null;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "beats_producer_id_fkey";
            columns: ["producer_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      beta_invites: {
        Row: {
          created_at: string;
          email: string;
          id: string;
          role: string;
          status: string;
        };
        Insert: {
          created_at?: string;
          email: string;
          id?: string;
          role: string;
          status?: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
          role?: string;
          status?: string;
        };
        Relationships: [];
      };
      events: {
        Row: {
          beat_id: string | null;
          created_at: string | null;
          event_type: string;
          id: string;
          metadata: Json | null;
          user_id: string | null;
        };
        Insert: {
          beat_id?: string | null;
          created_at?: string | null;
          event_type: string;
          id?: string;
          metadata?: Json | null;
          user_id?: string | null;
        };
        Update: {
          beat_id?: string | null;
          created_at?: string | null;
          event_type?: string;
          id?: string;
          metadata?: Json | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "events_beat_id_fkey";
            columns: ["beat_id"];
            isOneToOne: false;
            referencedRelation: "beats";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "events_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      performances: {
        Row: {
          artist_id: string | null;
          beat_id: string | null;
          caption: string | null;
          created_at: string | null;
          id: string;
          mixed_preview_url: string | null;
          vocal_url: string | null;
        };
        Insert: {
          artist_id?: string | null;
          beat_id?: string | null;
          caption?: string | null;
          created_at?: string | null;
          id?: string;
          mixed_preview_url?: string | null;
          vocal_url?: string | null;
        };
        Update: {
          artist_id?: string | null;
          beat_id?: string | null;
          caption?: string | null;
          created_at?: string | null;
          id?: string;
          mixed_preview_url?: string | null;
          vocal_url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "performances_artist_id_fkey";
            columns: ["artist_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "performances_beat_id_fkey";
            columns: ["beat_id"];
            isOneToOne: false;
            referencedRelation: "beats";
            referencedColumns: ["id"];
          },
        ];
      };
      producer_waitlist: {
        Row: {
          beta_beat_count: number | null;
          biggest_problem: string | null;
          contacted_at: string | null;
          created_at: string;
          current_platforms: string | null;
          email: string;
          genres: string | null;
          id: string;
          links: string | null;
          name: string;
          notes: string | null;
          producer_name: string;
          sells_beats: boolean | null;
          status: string;
        };
        Insert: {
          beta_beat_count?: number | null;
          biggest_problem?: string | null;
          contacted_at?: string | null;
          created_at?: string;
          current_platforms?: string | null;
          email: string;
          genres?: string | null;
          id?: string;
          links?: string | null;
          name: string;
          notes?: string | null;
          producer_name: string;
          sells_beats?: boolean | null;
          status?: string;
        };
        Update: {
          beta_beat_count?: number | null;
          biggest_problem?: string | null;
          contacted_at?: string | null;
          created_at?: string;
          current_platforms?: string | null;
          email?: string;
          genres?: string | null;
          id?: string;
          links?: string | null;
          name?: string;
          notes?: string | null;
          producer_name?: string;
          sells_beats?: boolean | null;
          status?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          avatar_url: string | null;
          created_at: string | null;
          display_name: string | null;
          id: string;
          role: string;
          username: string | null;
        };
        Insert: {
          avatar_url?: string | null;
          created_at?: string | null;
          display_name?: string | null;
          id: string;
          role: string;
          username?: string | null;
        };
        Update: {
          avatar_url?: string | null;
          created_at?: string | null;
          display_name?: string | null;
          id?: string;
          role?: string;
          username?: string | null;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      app_role: "admin" | "moderator" | "user";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const;
