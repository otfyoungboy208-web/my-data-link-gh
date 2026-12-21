export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          entity_id: string | null
          entity_type: string
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity_id?: string | null
          entity_type: string
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity_id?: string | null
          entity_type?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bundles: {
        Row: {
          active: boolean
          capacity_mb: number
          compare_at_pesewas: number | null
          created_at: string
          description: string
          featured: boolean
          id: string
          name: string
          network_id: string
          popular: boolean
          price_pesewas: number
          provider_sku: string | null
          size_label: string
          slug: string
          sort_order: number
          updated_at: string
          validity: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          capacity_mb: number
          compare_at_pesewas?: number | null
          created_at?: string
          description?: string
          featured?: boolean
          id?: string
          name: string
          network_id: string
          popular?: boolean
          price_pesewas: number
          provider_sku?: string | null
          size_label: string
          slug: string
          sort_order?: number
          updated_at?: string
          validity?: string
        }
        Update: {
          active?: boolean
          capacity_mb?: number
          compare_at_pesewas?: number | null
          created_at?: string
          description?: string
          featured?: boolean
          id?: string
          name?: string
          network_id?: string
          popular?: boolean
          price_pesewas?: number
          provider_sku?: string | null
          size_label?: string
          slug?: string
          sort_order?: number
          updated_at?: string
          validity?: string
        }
        Relationships: [
          {
            foreignKeyName: "bundles_network_id_fkey"
            columns: ["network_id"]
            isOneToOne: false
            referencedRelation: "networks"
            referencedColumns: ["id"]
          },
        ]
      }
      commerce_configuration: {
        Row: {
          enabled: boolean
          id: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          id?: boolean
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          id?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      contact_submissions: {
        Row: {
          created_at: string
          email: string
          id: string
          message: string
          name: string
          phone: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          message: string
          name: string
          phone?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          message?: string
          name?: string
          phone?: string | null
          status?: string
        }
        Relationships: []
      }
      networks: {
        Row: {
          active: boolean
          created_at: string
          description: string
          id: string
          name: string
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          description?: string
          id?: string
          name: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string
          id?: string
          name?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          kind: string
          message: string
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind?: string
          message: string
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          message?: string
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          amount_pesewas: number
          bundle_id: string
          bundle_name: string
          bundle_size: string
          created_at: string
          currency: string
          customer_email: string
          delivery_claimed_at: string | null
          failure_reason: string | null
          id: string
          idempotency_key: string
          network_id: string
          payment_method: string
          payment_status: Database["public"]["Enums"]["payment_status"]
          provider_batch_key: string | null
          provider_checked_at: string | null
          provider_reference: string | null
          provider_response: NonNullable<Json>
          provider_status: string | null
          recipient_phone: string
          reference: string
          status: Database["public"]["Enums"]["order_status"]
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_pesewas: number
          bundle_id: string
          bundle_name: string
          bundle_size: string
          created_at?: string
          currency?: string
          customer_email: string
          delivery_claimed_at?: string | null
          failure_reason?: string | null
          id?: string
          idempotency_key: string
          network_id: string
          payment_method: string
          payment_status?: Database["public"]["Enums"]["payment_status"]
          provider_batch_key?: string | null
          provider_checked_at?: string | null
          provider_reference?: string | null
          provider_response?: NonNullable<Json>
          provider_status?: string | null
          recipient_phone: string
          reference: string
          status?: Database["public"]["Enums"]["order_status"]
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          amount_pesewas?: number
          bundle_id?: string
          bundle_name?: string
          bundle_size?: string
          created_at?: string
          currency?: string
          customer_email?: string
          delivery_claimed_at?: string | null
          failure_reason?: string | null
          id?: string
          idempotency_key?: string
          network_id?: string
          payment_method?: string
          payment_status?: Database["public"]["Enums"]["payment_status"]
          provider_batch_key?: string | null
          provider_checked_at?: string | null
          provider_reference?: string | null
          provider_response?: NonNullable<Json>
          provider_status?: string | null
          recipient_phone?: string
          reference?: string
          status?: Database["public"]["Enums"]["order_status"]
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_bundle_id_fkey"
            columns: ["bundle_id"]
            isOneToOne: false
            referencedRelation: "bundles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_network_id_fkey"
            columns: ["network_id"]
            isOneToOne: false
            referencedRelation: "networks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount_pesewas: number
          created_at: string
          currency: string
          customer_email: string
          gateway_response: NonNullable<Json>
          id: string
          idempotency_key: string | null
          order_id: string | null
          paystack_access_code: string | null
          paystack_authorization_url: string | null
          purpose: string
          reference: string
          refund_claimed_at: string | null
          refund_id: string | null
          refund_status: string | null
          status: Database["public"]["Enums"]["payment_status"]
          updated_at: string
          user_id: string | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount_pesewas: number
          created_at?: string
          currency?: string
          customer_email: string
          gateway_response?: NonNullable<Json>
          id?: string
          idempotency_key?: string | null
          order_id?: string | null
          paystack_access_code?: string | null
          paystack_authorization_url?: string | null
          purpose: string
          reference: string
          refund_claimed_at?: string | null
          refund_id?: string | null
          refund_status?: string | null
          status?: Database["public"]["Enums"]["payment_status"]
          updated_at?: string
          user_id?: string | null
          verified_at?: string | null
        }
        Update: {
          amount_pesewas?: number
          created_at?: string
          currency?: string
          customer_email?: string
          gateway_response?: NonNullable<Json>
          id?: string
          idempotency_key?: string | null
          order_id?: string | null
          paystack_access_code?: string | null
          paystack_authorization_url?: string | null
          purpose?: string
          reference?: string
          refund_claimed_at?: string | null
          refund_id?: string | null
          refund_status?: string | null
          status?: Database["public"]["Enums"]["payment_status"]
          updated_at?: string
          user_id?: string | null
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          account_status: string
          avatar_url: string | null
          created_at: string
          email: string
          full_name: string
          id: string
          phone: string | null
          preferences: NonNullable<Json>
          referral_code: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_status?: string
          avatar_url?: string | null
          created_at?: string
          email: string
          full_name?: string
          id: string
          phone?: string | null
          preferences?: NonNullable<Json>
          referral_code: string
          updated_at?: string
        }
        Update: {
          account_status?: string
          avatar_url?: string | null
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          phone?: string | null
          preferences?: NonNullable<Json>
          referral_code?: string
          updated_at?: string
        }
        Relationships: []
      }
      provider_configs: {
        Row: {
          active: boolean
          base_url: string | null
          created_at: string
          id: string
          name: string
          secret_name: string | null
          settings: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          base_url?: string | null
          created_at?: string
          id?: string
          name: string
          secret_name?: string | null
          settings?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          active?: boolean
          base_url?: string | null
          created_at?: string
          id?: string
          name?: string
          secret_name?: string | null
          settings?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      provider_transactions: {
        Row: {
          created_at: string
          id: string
          idempotency_key: string
          order_id: string
          provider_name: string
          provider_reference: string | null
          request_payload: NonNullable<Json>
          response_payload: NonNullable<Json>
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          idempotency_key: string
          order_id: string
          provider_name: string
          provider_reference?: string | null
          request_payload?: NonNullable<Json>
          response_payload?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          idempotency_key?: string
          order_id?: string
          provider_name?: string
          provider_reference?: string | null
          request_payload?: NonNullable<Json>
          response_payload?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_transactions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      support_messages: {
        Row: {
          created_at: string
          id: string
          message: string
          sender_id: string | null
          sender_role: string
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message: string
          sender_id?: string | null
          sender_role: string
          ticket_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          sender_id?: string | null
          sender_role?: string
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_messages_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          created_at: string
          customer_email: string
          id: string
          priority: string
          reference: string
          status: string
          subject: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_email: string
          id?: string
          priority?: string
          reference: string
          status?: string
          subject: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          customer_email?: string
          id?: string
          priority?: string
          reference?: string
          status?: string
          subject?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "support_tickets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      wallet_transactions: {
        Row: {
          amount_pesewas: number
          balance_after_pesewas: number
          created_at: string
          description: string
          id: string
          kind: string
          metadata: NonNullable<Json>
          reference: string
          status: string
          user_id: string
          wallet_id: string
        }
        ComputedFields: never
        Insert: {
          amount_pesewas: number
          balance_after_pesewas: number
          created_at?: string
          description: string
          id?: string
          kind: string
          metadata?: NonNullable<Json>
          reference: string
          status?: string
          user_id: string
          wallet_id: string
        }
        Update: {
          amount_pesewas?: number
          balance_after_pesewas?: number
          created_at?: string
          description?: string
          id?: string
          kind?: string
          metadata?: NonNullable<Json>
          reference?: string
          status?: string
          user_id?: string
          wallet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallet_transactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["id"]
          },
        ]
      }
      wallets: {
        Row: {
          balance_pesewas: number
          created_at: string
          currency: string
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          balance_pesewas?: number
          created_at?: string
          currency?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          balance_pesewas?: number
          created_at?: string
          currency?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      website_settings: {
        Row: {
          description: string
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          description?: string
          key: string
          updated_at?: string
          value: NonNullable<Json>
        }
        Update: {
          description?: string
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      apply_wallet_credit: {
        Args: {
          p_amount: number
          p_description: string
          p_kind?: string
          p_reference: string
          p_user_id: string
        }
        Returns: string
      }
      apply_wallet_debit: {
        Args: {
          p_amount: number
          p_description: string
          p_reference: string
          p_user_id: string
        }
        Returns: string
      }
      claim_bulk_delivery: {
        Args: { p_batch_key: string; p_ids: string[] }
        Returns: boolean
      }
      claim_order_delivery: { Args: { p_order_id: string }; Returns: boolean }
      claim_paystack_refund: { Args: { p_reference: string }; Returns: boolean }
      confirm_paystack_payment: {
        Args: {
          p_gateway_response: Json
          p_reference: string
          p_status: string
        }
        Returns: Json
      }
      create_wallet_order: {
        Args: {
          p_bundle_id: string
          p_idempotency_key: string
          p_recipient_phone: string
          p_reference: string
        }
        Returns: string
      }
      get_admin_analytics: { Args: Record<PropertyKey, never>; Returns: Json }
      get_customer_metrics: { Args: Record<PropertyKey, never>; Returns: Json }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      refund_wallet_order: {
        Args: { p_order_id: string; p_reason: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "user"
      order_status:
        | "PENDING"
        | "PROCESSING"
        | "COMPLETED"
        | "FAILED"
        | "REFUNDED"
      payment_status:
        | "initialized"
        | "success"
        | "failed"
        | "cancelled"
        | "refunded"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
      order_status: [
        "PENDING",
        "PROCESSING",
        "COMPLETED",
        "FAILED",
        "REFUNDED",
      ],
      payment_status: [
        "initialized",
        "success",
        "failed",
        "cancelled",
        "refunded",
      ],
    },
  },
} as const
