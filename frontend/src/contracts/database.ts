// Generated from the migrations by `bun run db:types` in apps/web-dashboard. Do not edit.
// The `*_v1` functions return Json; their shapes are in m1.ts and catalog.ts.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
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
        ComputedFields: never;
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
      beta_invites: {
        Row: {
          access_since: string;
          created_at: string;
          email: string;
          id: string;
          role: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          access_since?: string;
          created_at?: string;
          email: string;
          id?: string;
          role: string;
          status?: string;
        };
        Update: {
          access_since?: string;
          created_at?: string;
          email?: string;
          id?: string;
          role?: string;
          status?: string;
        };
        Relationships: [];
      };
      listing_options: {
        Row: {
          delivery_days: number | null;
          enabled: boolean;
          files: string[];
          includes: string[];
          listing_id: string;
          name: string;
          option_key: string;
          position: number;
          price_cents: number;
          revisions: number | null;
          terms: Json | null;
        };
        ComputedFields: never;
        Insert: {
          delivery_days?: number | null;
          enabled?: boolean;
          files?: string[];
          includes?: string[];
          listing_id: string;
          name: string;
          option_key: string;
          position?: number;
          price_cents: number;
          revisions?: number | null;
          terms?: Json | null;
        };
        Update: {
          delivery_days?: number | null;
          enabled?: boolean;
          files?: string[];
          includes?: string[];
          listing_id?: string;
          name?: string;
          option_key?: string;
          position?: number;
          price_cents?: number;
          revisions?: number | null;
          terms?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "listing_options_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "listings";
            referencedColumns: ["id"];
          },
        ];
      };
      listings: {
        Row: {
          art_color: string;
          art_ink: string;
          art_motif: number;
          audio_path: string | null;
          bpm: number | null;
          bulk_buy: number | null;
          bulk_free: number | null;
          contents: string[];
          cover_path: string | null;
          created_at: string;
          currency: string;
          description: string;
          free_download: boolean;
          genre: string;
          id: string;
          listed_at: string;
          media_revision: number;
          moods: string[];
          musical_key: string | null;
          offers_enabled: boolean;
          post_id: string | null;
          preview_length_sec: number;
          preview_start_sec: number;
          published_at: string | null;
          removed_at: string | null;
          seller_id: string;
          status: string;
          tags: string[];
          title: string;
          type: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          art_color: string;
          art_ink: string;
          art_motif?: number;
          audio_path?: string | null;
          bpm?: number | null;
          bulk_buy?: number | null;
          bulk_free?: number | null;
          contents?: string[];
          cover_path?: string | null;
          created_at?: string;
          currency?: string;
          description?: string;
          free_download?: boolean;
          genre?: string;
          id?: string;
          listed_at?: never;
          media_revision?: number;
          moods?: string[];
          musical_key?: string | null;
          offers_enabled?: boolean;
          post_id?: string | null;
          preview_length_sec?: number;
          preview_start_sec?: number;
          published_at?: string | null;
          removed_at?: string | null;
          seller_id: string;
          status?: string;
          tags?: string[];
          title: string;
          type: string;
          updated_at?: string;
        };
        Update: {
          art_color?: string;
          art_ink?: string;
          art_motif?: number;
          audio_path?: string | null;
          bpm?: number | null;
          bulk_buy?: number | null;
          bulk_free?: number | null;
          contents?: string[];
          cover_path?: string | null;
          created_at?: string;
          currency?: string;
          description?: string;
          free_download?: boolean;
          genre?: string;
          id?: string;
          listed_at?: never;
          media_revision?: number;
          moods?: string[];
          musical_key?: string | null;
          offers_enabled?: boolean;
          post_id?: string | null;
          preview_length_sec?: number;
          preview_start_sec?: number;
          published_at?: string | null;
          removed_at?: string | null;
          seller_id?: string;
          status?: string;
          tags?: string[];
          title?: string;
          type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "listings_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "beats";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "listings_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "demos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "listings_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "sandbox_posts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "listings_seller_id_fkey";
            columns: ["seller_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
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
        ComputedFields: never;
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
          avatar: Json | null;
          bio: string;
          created_at: string;
          display_name: string;
          handle: string;
          id: string;
          links: NonNullable<Json>;
          location: string;
          role: string;
        };
        ComputedFields: never;
        Insert: {
          avatar?: Json | null;
          bio?: string;
          created_at?: string;
          display_name: string;
          handle: string;
          id?: string;
          links?: NonNullable<Json>;
          location?: string;
          role: string;
        };
        Update: {
          avatar?: Json | null;
          bio?: string;
          created_at?: string;
          display_name?: string;
          handle?: string;
          id?: string;
          links?: NonNullable<Json>;
          location?: string;
          role?: string;
        };
        Relationships: [];
      };
      sandbox_posts: {
        Row: {
          audio_path: string;
          author_id: string;
          beat_id: string | null;
          beat_kind: string | null;
          bpm: number | null;
          caption: string | null;
          cover_path: string | null;
          created_at: string;
          genre: string | null;
          id: string;
          kind: string;
          listing_id: string | null;
          media_revision: number;
          mood: string | null;
          musical_key: string | null;
          overlays: Json | null;
          poster_path: string | null;
          removed_at: string | null;
          tags: string[] | null;
          title: string;
          video_path: string | null;
        };
        ComputedFields: never;
        Insert: {
          audio_path: string;
          author_id?: string;
          beat_id?: string | null;
          beat_kind?: never;
          bpm?: number | null;
          caption?: string | null;
          cover_path?: string | null;
          created_at?: string;
          genre?: string | null;
          id?: string;
          kind: string;
          listing_id?: string | null;
          media_revision?: number;
          mood?: string | null;
          musical_key?: string | null;
          overlays?: Json | null;
          poster_path?: string | null;
          removed_at?: string | null;
          tags?: string[] | null;
          title: string;
          video_path?: string | null;
        };
        Update: {
          audio_path?: string;
          author_id?: string;
          beat_id?: string | null;
          beat_kind?: never;
          bpm?: number | null;
          caption?: string | null;
          cover_path?: string | null;
          created_at?: string;
          genre?: string | null;
          id?: string;
          kind?: string;
          listing_id?: string | null;
          media_revision?: number;
          mood?: string | null;
          musical_key?: string | null;
          overlays?: Json | null;
          poster_path?: string | null;
          removed_at?: string | null;
          tags?: string[] | null;
          title?: string;
          video_path?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sandbox_posts_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sandbox_posts_beat_id_beat_kind_fkey";
            columns: ["beat_id", "beat_kind"];
            isOneToOne: false;
            referencedRelation: "beats";
            referencedColumns: ["id", "kind"];
          },
          {
            foreignKeyName: "sandbox_posts_beat_id_beat_kind_fkey";
            columns: ["beat_id", "beat_kind"];
            isOneToOne: false;
            referencedRelation: "demos";
            referencedColumns: ["id", "kind"];
          },
          {
            foreignKeyName: "sandbox_posts_beat_id_beat_kind_fkey";
            columns: ["beat_id", "beat_kind"];
            isOneToOne: false;
            referencedRelation: "sandbox_posts";
            referencedColumns: ["id", "kind"];
          },
          {
            foreignKeyName: "sandbox_posts_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "listings";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        ComputedFields: never;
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
      beats: {
        Row: {
          audio_path: string;
          author_id: string;
          bpm: number | null;
          caption: string | null;
          cover_path: string | null;
          created_at: string;
          genre: string | null;
          id: string;
          kind: string;
          listing_id: string | null;
          mood: string | null;
          musical_key: string | null;
          overlays: Json | null;
          poster_path: string | null;
          tags: string[] | null;
          title: string;
          video_path: string | null;
        };
        ComputedFields: never;
        Insert: {
          audio_path?: string | null;
          author_id?: string | null;
          bpm?: number | null;
          caption?: string | null;
          cover_path?: string | null;
          created_at?: string | null;
          genre?: string | null;
          id?: string | null;
          kind?: string | null;
          listing_id?: string | null;
          mood?: string | null;
          musical_key?: string | null;
          overlays?: Json | null;
          poster_path?: string | null;
          tags?: string[] | null;
          title?: string | null;
          video_path?: string | null;
        };
        Update: {
          audio_path?: string | null;
          author_id?: string | null;
          bpm?: number | null;
          caption?: string | null;
          cover_path?: string | null;
          created_at?: string | null;
          genre?: string | null;
          id?: string | null;
          kind?: string | null;
          listing_id?: string | null;
          mood?: string | null;
          musical_key?: string | null;
          overlays?: Json | null;
          poster_path?: string | null;
          tags?: string[] | null;
          title?: string | null;
          video_path?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sandbox_posts_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sandbox_posts_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "listings";
            referencedColumns: ["id"];
          },
        ];
      };
      demos: {
        Row: {
          audio_path: string;
          author_id: string;
          beat_id: string | null;
          caption: string | null;
          cover_path: string | null;
          created_at: string;
          id: string;
          kind: string;
          listing_id: string | null;
          overlays: Json | null;
          poster_path: string | null;
          title: string;
          video_path: string | null;
        };
        ComputedFields: never;
        Insert: {
          audio_path?: string | null;
          author_id?: string | null;
          beat_id?: string | null;
          caption?: string | null;
          cover_path?: string | null;
          created_at?: string | null;
          id?: string | null;
          kind?: string | null;
          listing_id?: string | null;
          overlays?: Json | null;
          poster_path?: string | null;
          title?: string | null;
          video_path?: string | null;
        };
        Update: {
          audio_path?: string | null;
          author_id?: string | null;
          beat_id?: string | null;
          caption?: string | null;
          cover_path?: string | null;
          created_at?: string | null;
          id?: string | null;
          kind?: string | null;
          listing_id?: string | null;
          overlays?: Json | null;
          poster_path?: string | null;
          title?: string | null;
          video_path?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sandbox_posts_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sandbox_posts_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "listings";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      accept_delivery_v1: { Args: { item_id: string }; Returns: Json };
      accept_terms_v1: { Args: { version: string }; Returns: undefined };
      add_comment_v1: { Args: { body: string; comment_id: string; parent_id?: string; post_id: string }; Returns: Json };
      appeal_decision_v1: { Args: { decision_id: string; message: string }; Returns: Json };
      attach_listing_file_v1: { Args: { kind: string; listing_id: string; master_path: string; name: string }; Returns: Json };
      cancel_purchase_v1: { Args: { item_id: string }; Returns: Json };
      claim_media_job_v1: { Args: { actor: string; attempt_id: string; upload_id: string }; Returns: Json };
      claim_push_receipts_v1: { Args: Record<PropertyKey, never>; Returns: Json };
      claim_push_v1: { Args: { batch?: number }; Returns: Json };
      claim_sandbox_upload_v1: { Args: { actor: string; attempt_id: string; upload_id: string }; Returns: Json };
      clear_conversation_v1: { Args: { conversation_id: string }; Returns: undefined };
      commerce_claim_work_v1: { Args: { job_limit?: number }; Returns: Json };
      commerce_close_checkout_v1: { Args: { order_id: string }; Returns: boolean };
      commerce_dispute_v1: { Args: { dispute: string; outcome: string; payment_intent: string }; Returns: undefined };
      commerce_finish_work_v1: {
        Args: { amount?: number; currency?: string; error?: string; item_id: string; kind: string; stripe_id: string };
        Returns: undefined;
      };
      commerce_licence_v1: { Args: { buyer: string; item_id: string }; Returns: Json };
      commerce_mark_paid_v1: {
        Args: {
          charge: string;
          charged_cents: number;
          currency: string;
          goods_cents: number;
          order_id: string;
          payment_intent: string;
          session_id: string;
        };
        Returns: string;
      };
      commerce_master_in_use_v1: { Args: { master_path: string }; Returns: boolean };
      commerce_open_checkout_v1: { Args: { order_id: string; session_id: string }; Returns: boolean };
      commerce_record_event_v1: { Args: { event_id: string; event_type: string }; Returns: undefined };
      commerce_refund_failed_v1: { Args: { error: string; refund_id: string }; Returns: undefined };
      commerce_refunded_elsewhere_v1: { Args: { payment_intent: string }; Returns: undefined };
      commerce_save_licence_v1: { Args: { licence_id: string; path: string; sha256: string }; Returns: string };
      commerce_save_seller_v1: { Args: { account_id: string; profile_id: string }; Returns: undefined };
      commerce_seller_ready_v1: { Args: { account_id: string; ready: boolean }; Returns: undefined };
      commerce_seller_v1: { Args: { profile_id: string }; Returns: string };
      commerce_session_v1: { Args: { order_id: string }; Returns: string };
      create_order_v1: {
        Args: { client_key: string; expected_cents: number; items: Json; licensee: string; platform: string };
        Returns: Json;
      };
      decide_demo_signup_v1: { Args: { signup_id: string; status: string }; Returns: undefined };
      declare_rights_v1: {
        Args: { sample_details: string; samples: string; target_id: string; target_type: string; terms_version: string };
        Returns: undefined;
      };
      delete_account_v1: { Args: Record<PropertyKey, never>; Returns: undefined };
      delete_comment_v1: { Args: { comment_id: string }; Returns: undefined };
      delete_demo_signup_v1: { Args: { signup_id: string }; Returns: undefined };
      deliver_service_v1: { Args: { item_id: string; note: string }; Returns: Json };
      discover_v1: { Args: Record<PropertyKey, never>; Returns: Json };
      export_my_data_v1: { Args: Record<PropertyKey, never>; Returns: Json };
      find_content_v1: { Args: { query: string }; Returns: Json };
      finish_media_job_v1: { Args: { actor: string; attempt_id: string; outcome: Json; upload_id: string }; Returns: Json };
      finish_push_receipts_v1: { Args: { checked: string[]; dead: string[] }; Returns: undefined };
      finish_push_v1: { Args: { dead: string[]; done: number[]; tickets: Json }; Returns: undefined };
      finish_sandbox_upload_v1: { Args: { actor: string; attempt_id: string; outcome: Json; upload_id: string }; Returns: Json };
      follow_profile_v1: { Args: { profile_id: string }; Returns: Json };
      get_conversation_v1: { Args: { conversation_id: string }; Returns: Json };
      get_listing_v1: { Args: { listing_id: string }; Returns: Json };
      get_order_v1: { Args: { order_id: string }; Returns: Json };
      get_person_v1: { Args: { profile_id: string }; Returns: Json };
      get_post_v1: { Args: { post_id: string }; Returns: Json };
      get_profile_v1: { Args: { profile_id: string }; Returns: Json };
      get_report_v1: { Args: { report_id: string }; Returns: Json };
      handle_available_v1: { Args: { candidate: string }; Returns: boolean };
      inbox_counts_v1: { Args: Record<PropertyKey, never>; Returns: Json };
      inspect_content_v1: { Args: { target_id: string; target_type: string }; Returns: Json };
      like_post_v1: { Args: { post_id: string }; Returns: Json };
      list_blocked_people_v1: { Args: Record<PropertyKey, never>; Returns: Json };
      list_blocked_terms_v1: { Args: Record<PropertyKey, never>; Returns: Json };
      list_comments_v1: { Args: { cursor?: string; page_limit?: number; post_id: string }; Returns: Json };
      list_conversations_v1: { Args: { cursor?: string; page_limit?: number }; Returns: Json };
      list_demo_signups_v1: { Args: { cursor?: string; page_limit?: number; status?: string }; Returns: Json };
      list_demos_for_beat_v1: { Args: { beat_id: string; cursor?: string; page_limit?: number }; Returns: Json };
      list_drops_v1: { Args: { cursor?: string; page_limit?: number }; Returns: Json };
      list_feedback_v1: { Args: { cursor?: string; open_only?: boolean; page_limit?: number }; Returns: Json };
      list_followed_ids_v1: { Args: Record<PropertyKey, never>; Returns: Json };
      list_followed_people_v1: { Args: { cursor?: string; page_limit?: number; profile_id: string }; Returns: Json };
      list_followers_v1: { Args: { cursor?: string; page_limit?: number; profile_id: string }; Returns: Json };
      list_following_v1: { Args: { cursor?: string; page_limit?: number }; Returns: Json };
      list_listing_files_v1: { Args: { listing_id: string }; Returns: Json };
      list_listings_v1: { Args: { cursor?: string; listing_type?: string; page_limit?: number; seller_id?: string }; Returns: Json };
      list_messages_v1: { Args: { after_seq?: number; before_seq?: number; conversation_id: string; page_limit?: number }; Returns: Json };
      list_my_decisions_v1: { Args: Record<PropertyKey, never>; Returns: Json };
      list_my_listings_v1: { Args: { cursor?: string; page_limit?: number }; Returns: Json };
      list_my_reports_v1: { Args: Record<PropertyKey, never>; Returns: Json };
      list_notifications_v1: { Args: { cursor?: string; page_limit?: number }; Returns: Json };
      list_people_v1: { Args: { page_limit?: number; search?: string }; Returns: Json };
      list_posts_v1: { Args: { cursor?: string; lane: string; page_limit?: number }; Returns: Json };
      list_profile_posts_v1: { Args: { cursor?: string; page_limit?: number; profile_id: string }; Returns: Json };
      list_purchases_v1: { Args: { cursor?: string; page_limit?: number }; Returns: Json };
      list_reports_v1: { Args: { cursor?: string; page_limit?: number; status_filter?: string }; Returns: Json };
      list_sales_v1: { Args: { cursor?: string; page_limit?: number }; Returns: Json };
      list_saved_beats_v1: { Args: { cursor?: string; page_limit?: number }; Returns: Json };
      mark_conversation_v1: { Args: { conversation_id: string; opened?: boolean; up_to: number }; Returns: undefined };
      mark_notifications_read_v1: { Args: { up_to: string }; Returns: undefined };
      media_master_v1: {
        Args: { master_path: string };
        Returns: {
          bytes: number;
          content_type: string;
          duration_sec: number;
          filename: string;
          owner_id: string;
          sha256: string;
        }[];
      };
      moderate_v1: {
        Args: { action: string; ground: string; notice_id?: string; statement: string; target_id: string; target_type: string };
        Returns: Json;
      };
      moderation_queue_v1: { Args: { cursor?: string; open_only?: boolean; page_limit?: number; queue: string }; Returns: Json };
      notification_preferences_v1: { Args: Record<PropertyKey, never>; Returns: Json };
      open_conversation_v1: { Args: { profile_id: string }; Returns: Json };
      payout_summary_v1: { Args: Record<PropertyKey, never>; Returns: Json };
      purchase_file_v1: { Args: { file_id: string; item_id: string }; Returns: Json };
      quote_cart_v1: { Args: { items: Json; platform: string }; Returns: Json };
      record_feed_events_v1: { Args: { events: Json }; Returns: number };
      record_share_v1: { Args: { channel: string; post_id: string }; Returns: Json };
      refund_sale_v1: { Args: { item_id: string }; Returns: Json };
      register_push_token_v1: { Args: { platform: string; token: string }; Returns: undefined };
      reject_takedown_notice_v1: { Args: { notice_id: string; reason: string }; Returns: undefined };
      report_content_v1: { Args: { note?: string; reason_code: string; target_id: string; target_type: string }; Returns: Json };
      report_post_v1: { Args: { note?: string; post_id: string; reason_code: string }; Returns: Json };
      reserve_media_job_v1: {
        Args: { filename: string; mime: string; options?: Json; size_bytes: number; upload_id: string; upload_kind: string };
        Returns: Json;
      };
      reserve_sandbox_upload_v1: {
        Args: { filename: string; mime: string; post_kind: string; size_bytes: number; upload_id: string };
        Returns: Json;
      };
      resolve_report_v1: { Args: { reason: string; report_id: string; status: string }; Returns: Json };
      respond_to_offer_v1: { Args: { answer: string; offer_id: string }; Returns: Json };
      review_decision_v1: { Args: { decision_id: string; reason: string; reversed: boolean }; Returns: Json };
      sandbox_access_v1: { Args: Record<PropertyKey, never>; Returns: string };
      save_beat_v1: { Args: { post_id: string }; Returns: Json };
      save_listing_v1: { Args: { listing: Json; publish: boolean }; Returns: Json };
      search_people_v1: { Args: { page_limit?: number; query: string }; Returns: Json };
      search_posts_v1: { Args: { cursor?: string; page_limit?: number; post_kind?: string; query: string }; Returns: Json };
      send_message_v1: { Args: { attachment?: Json; body?: string; client_id: string; conversation_id: string }; Returns: Json };
      set_account_suspended_v1: { Args: { invite_id: string; reason: string; suspended: boolean }; Returns: Json };
      set_block_v1: { Args: { enabled: boolean; target_id: string }; Returns: undefined };
      set_blocked_term_v1: { Args: { anywhere: boolean; enabled: boolean; term: string }; Returns: undefined };
      set_comment_like_v1: { Args: { comment_id: string; liked: boolean }; Returns: Json };
      set_conversation_muted_v1: { Args: { conversation_id: string; muted: boolean }; Returns: undefined };
      set_feedback_handled_v1: { Args: { feedback_id: string; handled: boolean }; Returns: undefined };
      set_listing_status_v1: { Args: { listing_id: string; status: string }; Returns: Json };
      set_mute_v1: { Args: { enabled: boolean; target_id: string }; Returns: undefined };
      set_notification_preferences_v1: {
        Args: { activity?: boolean; messages?: boolean; offers?: boolean; sales?: boolean };
        Returns: Json;
      };
      set_post_removed_v1: { Args: { post_id: string; reason: string; removed: boolean }; Returns: Json };
      submit_demo_signup_v1: { Args: { email: string; link?: string; name: string }; Returns: undefined };
      submit_feedback_v1: { Args: { app_version?: string; feedback_id: string; message: string; platform: string }; Returns: undefined };
      submit_takedown_notice_v1: { Args: { notice: Json }; Returns: Json };
      sweep_media_jobs_v1: {
        Args: Record<PropertyKey, never>;
        Returns: {
          bucket: string;
          path: string;
        }[];
      };
      sweep_sandbox_uploads_v1: {
        Args: Record<PropertyKey, never>;
        Returns: {
          bucket: string;
          path: string;
        }[];
      };
      takedown_notice_status_v1: { Args: { email?: string; reference: string }; Returns: Json };
      unfollow_profile_v1: { Args: { profile_id: string }; Returns: Json };
      unlike_post_v1: { Args: { post_id: string }; Returns: Json };
      unregister_push_token_v1: { Args: { token: string }; Returns: undefined };
      unsave_beat_v1: { Args: { post_id: string }; Returns: Json };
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

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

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
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
