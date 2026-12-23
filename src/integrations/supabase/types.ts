export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1";
  };
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      account_transfers: {
        Row: {
          amount: number;
          company_id: string;
          created_at: string;
          created_by: string | null;
          description: string | null;
          from_account_id: string;
          id: string;
          idempotency_key: string | null;
          to_account_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          from_account_id: string;
          id?: string;
          idempotency_key?: string | null;
          to_account_id: string;
        };
        Update: {
          amount?: number;
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          from_account_id?: string;
          id?: string;
          idempotency_key?: string | null;
          to_account_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "account_transfers_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "account_transfers_from_account_id_fkey";
            columns: ["from_account_id"];
            isOneToOne: false;
            referencedRelation: "bank_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "account_transfers_to_account_id_fkey";
            columns: ["to_account_id"];
            isOneToOne: false;
            referencedRelation: "bank_accounts";
            referencedColumns: ["id"];
          },
        ];
      };
      api_audit_logs: {
        Row: {
          api_key_id: string | null;
          client_ip: string | null;
          company_id: string | null;
          created_at: string;
          endpoint: string;
          id: string;
          metadata: NonNullable<Json>;
          method: string;
          rejection_code: string | null;
          status_code: number;
        };
        ComputedFields: never;
        Insert: {
          api_key_id?: string | null;
          client_ip?: string | null;
          company_id?: string | null;
          created_at?: string;
          endpoint: string;
          id?: string;
          metadata?: NonNullable<Json>;
          method: string;
          rejection_code?: string | null;
          status_code: number;
        };
        Update: {
          api_key_id?: string | null;
          client_ip?: string | null;
          company_id?: string | null;
          created_at?: string;
          endpoint?: string;
          id?: string;
          metadata?: NonNullable<Json>;
          method?: string;
          rejection_code?: string | null;
          status_code?: number;
        };
        Relationships: [
          {
            foreignKeyName: "api_audit_logs_api_key_id_fkey";
            columns: ["api_key_id"];
            isOneToOne: false;
            referencedRelation: "api_keys";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "api_audit_logs_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      api_idempotency_keys: {
        Row: {
          company_id: string;
          created_at: string;
          endpoint: string;
          expires_at: string;
          id: string;
          idempotency_key: string;
          integration_provider: string;
          request_hash: string;
          response_body: NonNullable<Json>;
          response_status: number;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          endpoint: string;
          expires_at?: string;
          id?: string;
          idempotency_key: string;
          integration_provider?: string;
          request_hash: string;
          response_body: NonNullable<Json>;
          response_status: number;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          endpoint?: string;
          expires_at?: string;
          id?: string;
          idempotency_key?: string;
          integration_provider?: string;
          request_hash?: string;
          response_body?: NonNullable<Json>;
          response_status?: number;
        };
        Relationships: [
          {
            foreignKeyName: "api_idempotency_keys_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      api_keys: {
        Row: {
          active: boolean;
          company_id: string;
          created_at: string;
          expires_at: string | null;
          id: string;
          integration_connection_id: string | null;
          integration_id: string;
          key_hash: string;
          key_prefix: string;
          last_used_at: string | null;
          name: string;
          rate_limit_per_min: number;
          revoked_at: string | null;
          revoked_reason: string | null;
          rotated_from_id: string | null;
          scopes: string[];
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          company_id: string;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          integration_connection_id?: string | null;
          integration_id?: string;
          key_hash: string;
          key_prefix: string;
          last_used_at?: string | null;
          name: string;
          rate_limit_per_min?: number;
          revoked_at?: string | null;
          revoked_reason?: string | null;
          rotated_from_id?: string | null;
          scopes?: string[];
        };
        Update: {
          active?: boolean;
          company_id?: string;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          integration_connection_id?: string | null;
          integration_id?: string;
          key_hash?: string;
          key_prefix?: string;
          last_used_at?: string | null;
          name?: string;
          rate_limit_per_min?: number;
          revoked_at?: string | null;
          revoked_reason?: string | null;
          rotated_from_id?: string | null;
          scopes?: string[];
        };
        Relationships: [
          {
            foreignKeyName: "api_keys_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "api_keys_integration_connection_id_fkey";
            columns: ["integration_connection_id"];
            isOneToOne: false;
            referencedRelation: "integration_connections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "api_keys_rotated_from_id_fkey";
            columns: ["rotated_from_id"];
            isOneToOne: false;
            referencedRelation: "api_keys";
            referencedColumns: ["id"];
          },
        ];
      };
      api_rate_limit_buckets: {
        Row: {
          api_key_id: string;
          request_count: number;
          window_minute: string;
        };
        ComputedFields: never;
        Insert: {
          api_key_id: string;
          request_count?: number;
          window_minute: string;
        };
        Update: {
          api_key_id?: string;
          request_count?: number;
          window_minute?: string;
        };
        Relationships: [
          {
            foreignKeyName: "api_rate_limit_buckets_api_key_id_fkey";
            columns: ["api_key_id"];
            isOneToOne: false;
            referencedRelation: "api_keys";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_logs: {
        Row: {
          action: string;
          actor_email: string | null;
          company_id: string | null;
          created_at: string;
          details: string | null;
          entity_id: string | null;
          entity_type: string;
          entry_hash: string | null;
          id: string;
          new_data: Json | null;
          old_data: Json | null;
          outcome: string;
          prev_hash: string | null;
          reason: string | null;
          source_origin: string;
          terminal_id: string | null;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_email?: string | null;
          company_id?: string | null;
          created_at?: string;
          details?: string | null;
          entity_id?: string | null;
          entity_type: string;
          entry_hash?: string | null;
          id?: string;
          new_data?: Json | null;
          old_data?: Json | null;
          outcome?: string;
          prev_hash?: string | null;
          reason?: string | null;
          source_origin?: string;
          terminal_id?: string | null;
          user_id?: string | null;
        };
        Update: {
          action?: string;
          actor_email?: string | null;
          company_id?: string | null;
          created_at?: string;
          details?: string | null;
          entity_id?: string | null;
          entity_type?: string;
          entry_hash?: string | null;
          id?: string;
          new_data?: Json | null;
          old_data?: Json | null;
          outcome?: string;
          prev_hash?: string | null;
          reason?: string | null;
          source_origin?: string;
          terminal_id?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "audit_logs_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      bank_account_movements: {
        Row: {
          amount: number;
          balance_after: number;
          bank_account_id: string;
          company_id: string;
          created_at: string;
          created_by: string | null;
          description: string | null;
          id: string;
          idempotency_key: string | null;
          kind: string;
          payment_method: string | null;
          reference_id: string | null;
          reference_type: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          balance_after: number;
          bank_account_id: string;
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          idempotency_key?: string | null;
          kind: string;
          payment_method?: string | null;
          reference_id?: string | null;
          reference_type?: string | null;
        };
        Update: {
          amount?: number;
          balance_after?: number;
          bank_account_id?: string;
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          idempotency_key?: string | null;
          kind?: string;
          payment_method?: string | null;
          reference_id?: string | null;
          reference_type?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "bank_account_movements_bank_account_id_fkey";
            columns: ["bank_account_id"];
            isOneToOne: false;
            referencedRelation: "bank_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bank_account_movements_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      bank_accounts: {
        Row: {
          active: boolean;
          bank_name: string | null;
          company_id: string;
          created_at: string;
          current_balance: number;
          id: string;
          initial_balance: number;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          bank_name?: string | null;
          company_id: string;
          created_at?: string;
          current_balance?: number;
          id?: string;
          initial_balance?: number;
          name: string;
        };
        Update: {
          active?: boolean;
          bank_name?: string | null;
          company_id?: string;
          created_at?: string;
          current_balance?: number;
          id?: string;
          initial_balance?: number;
          name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bank_accounts_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      card_receivables: {
        Row: {
          bank_account_id: string | null;
          brand: string;
          company_id: string;
          created_at: string;
          expected_date: string;
          fee_amount: number;
          fee_percent: number;
          gross_amount: number;
          id: string;
          installment_count: number;
          installment_number: number;
          installments: number;
          modality: string;
          net_amount: number;
          sale_id: string | null;
          sale_payment_id: string | null;
          settled: boolean;
          settled_amount: number;
          settled_at: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          bank_account_id?: string | null;
          brand?: string;
          company_id: string;
          created_at?: string;
          expected_date?: string;
          fee_amount?: number;
          fee_percent?: number;
          gross_amount?: number;
          id?: string;
          installment_count?: number;
          installment_number?: number;
          installments?: number;
          modality?: string;
          net_amount?: number;
          sale_id?: string | null;
          sale_payment_id?: string | null;
          settled?: boolean;
          settled_amount?: number;
          settled_at?: string | null;
          status?: string;
        };
        Update: {
          bank_account_id?: string | null;
          brand?: string;
          company_id?: string;
          created_at?: string;
          expected_date?: string;
          fee_amount?: number;
          fee_percent?: number;
          gross_amount?: number;
          id?: string;
          installment_count?: number;
          installment_number?: number;
          installments?: number;
          modality?: string;
          net_amount?: number;
          sale_id?: string | null;
          sale_payment_id?: string | null;
          settled?: boolean;
          settled_amount?: number;
          settled_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "card_receivables_bank_account_id_fkey";
            columns: ["bank_account_id"];
            isOneToOne: false;
            referencedRelation: "bank_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "card_receivables_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "card_receivables_sale_payment_id_fkey";
            columns: ["sale_payment_id"];
            isOneToOne: false;
            referencedRelation: "sale_payments";
            referencedColumns: ["id"];
          },
        ];
      };
      cash_movements: {
        Row: {
          amount: number;
          company_id: string | null;
          created_at: string;
          id: string;
          kind: string;
          reason: string | null;
          refund_id: string | null;
          sale_id: string | null;
          session_id: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          company_id?: string | null;
          created_at?: string;
          id?: string;
          kind: string;
          reason?: string | null;
          refund_id?: string | null;
          sale_id?: string | null;
          session_id: string;
          user_id?: string | null;
        };
        Update: {
          amount?: number;
          company_id?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          reason?: string | null;
          refund_id?: string | null;
          sale_id?: string | null;
          session_id?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "cash_movements_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cash_movements_refund_id_fkey";
            columns: ["refund_id"];
            isOneToOne: false;
            referencedRelation: "sale_refunds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cash_movements_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cash_movements_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "cash_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      cash_registers: {
        Row: {
          active: boolean;
          company_id: string;
          created_at: string;
          id: string;
          name: string;
          terminal_code: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          company_id: string;
          created_at?: string;
          id?: string;
          name: string;
          terminal_code: string;
        };
        Update: {
          active?: boolean;
          company_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          terminal_code?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cash_registers_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      cash_sessions: {
        Row: {
          blind_closing: boolean;
          closed_at: string | null;
          company_id: string | null;
          counted_amount: number | null;
          difference_amount: number | null;
          difference_justification: string | null;
          expected_amount: number | null;
          id: string;
          manager_review_notes: string | null;
          manager_reviewed_at: string | null;
          manager_reviewed_by: string | null;
          notes: string | null;
          opened_at: string;
          opening_amount: number;
          register_id: string | null;
          shift_label: string;
          status: string;
          terminal_name: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          blind_closing?: boolean;
          closed_at?: string | null;
          company_id?: string | null;
          counted_amount?: number | null;
          difference_amount?: number | null;
          difference_justification?: string | null;
          expected_amount?: number | null;
          id?: string;
          manager_review_notes?: string | null;
          manager_reviewed_at?: string | null;
          manager_reviewed_by?: string | null;
          notes?: string | null;
          opened_at?: string;
          opening_amount?: number;
          register_id?: string | null;
          shift_label?: string;
          status?: string;
          terminal_name?: string | null;
          user_id?: string;
        };
        Update: {
          blind_closing?: boolean;
          closed_at?: string | null;
          company_id?: string | null;
          counted_amount?: number | null;
          difference_amount?: number | null;
          difference_justification?: string | null;
          expected_amount?: number | null;
          id?: string;
          manager_review_notes?: string | null;
          manager_reviewed_at?: string | null;
          manager_reviewed_by?: string | null;
          notes?: string | null;
          opened_at?: string;
          opening_amount?: number;
          register_id?: string | null;
          shift_label?: string;
          status?: string;
          terminal_name?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cash_sessions_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cash_sessions_register_id_fkey";
            columns: ["register_id"];
            isOneToOne: false;
            referencedRelation: "cash_registers";
            referencedColumns: ["id"];
          },
        ];
      };
      companies: {
        Row: {
          address: string | null;
          business_segment: string;
          city_state: string | null;
          created_at: string;
          enabled_modules: NonNullable<Json>;
          id: string;
          logo_url: string | null;
          manager_pin: string | null;
          name: string;
          offline_enabled: boolean;
          offline_max_hours: number;
          offline_max_sales: number;
          phone: string | null;
          pix_key: string | null;
          receipt_footer: string | null;
          timezone: string;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          business_segment?: string;
          city_state?: string | null;
          created_at?: string;
          enabled_modules?: NonNullable<Json>;
          id?: string;
          logo_url?: string | null;
          manager_pin?: string | null;
          name: string;
          offline_enabled?: boolean;
          offline_max_hours?: number;
          offline_max_sales?: number;
          phone?: string | null;
          pix_key?: string | null;
          receipt_footer?: string | null;
          timezone?: string;
        };
        Update: {
          address?: string | null;
          business_segment?: string;
          city_state?: string | null;
          created_at?: string;
          enabled_modules?: NonNullable<Json>;
          id?: string;
          logo_url?: string | null;
          manager_pin?: string | null;
          name?: string;
          offline_enabled?: boolean;
          offline_max_hours?: number;
          offline_max_sales?: number;
          phone?: string | null;
          pix_key?: string | null;
          receipt_footer?: string | null;
          timezone?: string;
        };
        Relationships: [];
      };
      company_data_governance_policies: {
        Row: {
          allow_customer_hard_delete_without_sales: boolean;
          audit_log_retention_months: number;
          company_id: string;
          customer_retention_months: number;
          dpo_email: string | null;
          dpo_name: string | null;
          mask_pii_for_operators: boolean;
          recovery_window_days: number;
          require_reason_for_erasure: boolean;
          require_reason_for_export: boolean;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          allow_customer_hard_delete_without_sales?: boolean;
          audit_log_retention_months?: number;
          company_id: string;
          customer_retention_months?: number;
          dpo_email?: string | null;
          dpo_name?: string | null;
          mask_pii_for_operators?: boolean;
          recovery_window_days?: number;
          require_reason_for_erasure?: boolean;
          require_reason_for_export?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          allow_customer_hard_delete_without_sales?: boolean;
          audit_log_retention_months?: number;
          company_id?: string;
          customer_retention_months?: number;
          dpo_email?: string | null;
          dpo_name?: string | null;
          mask_pii_for_operators?: boolean;
          recovery_window_days?: number;
          require_reason_for_erasure?: boolean;
          require_reason_for_export?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "company_data_governance_policies_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: true;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      company_invites: {
        Row: {
          company_id: string;
          created_at: string;
          email: string;
          full_name: string | null;
          id: string;
          invited_by: string | null;
          role_id: string;
          status: string;
          token: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          email: string;
          full_name?: string | null;
          id?: string;
          invited_by?: string | null;
          role_id: string;
          status?: string;
          token?: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          email?: string;
          full_name?: string | null;
          id?: string;
          invited_by?: string | null;
          role_id?: string;
          status?: string;
          token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "company_invites_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "company_invites_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "company_roles";
            referencedColumns: ["id"];
          },
        ];
      };
      company_roles: {
        Row: {
          can_configure_company: boolean;
          can_manage_products: boolean;
          can_manage_subscription: boolean;
          can_manage_suppliers: boolean;
          can_move_stock: boolean;
          can_open_cash: boolean;
          can_pay_suppliers: boolean;
          can_perform_inventory: boolean;
          can_sell: boolean;
          can_view_costs: boolean;
          can_view_profits: boolean;
          cancel_sale_mode: string;
          close_cash_mode: string;
          company_id: string;
          created_at: string;
          discount_mode: string;
          fiscal_settings_mode: string;
          id: string;
          is_system: boolean;
          manage_users_mode: string;
          max_discount_percent: number;
          name: string;
          refund_sale_mode: string;
          slug: string;
        };
        ComputedFields: never;
        Insert: {
          can_configure_company?: boolean;
          can_manage_products?: boolean;
          can_manage_subscription?: boolean;
          can_manage_suppliers?: boolean;
          can_move_stock?: boolean;
          can_open_cash?: boolean;
          can_pay_suppliers?: boolean;
          can_perform_inventory?: boolean;
          can_sell?: boolean;
          can_view_costs?: boolean;
          can_view_profits?: boolean;
          cancel_sale_mode?: string;
          close_cash_mode?: string;
          company_id: string;
          created_at?: string;
          discount_mode?: string;
          fiscal_settings_mode?: string;
          id?: string;
          is_system?: boolean;
          manage_users_mode?: string;
          max_discount_percent?: number;
          name: string;
          refund_sale_mode?: string;
          slug: string;
        };
        Update: {
          can_configure_company?: boolean;
          can_manage_products?: boolean;
          can_manage_subscription?: boolean;
          can_manage_suppliers?: boolean;
          can_move_stock?: boolean;
          can_open_cash?: boolean;
          can_pay_suppliers?: boolean;
          can_perform_inventory?: boolean;
          can_sell?: boolean;
          can_view_costs?: boolean;
          can_view_profits?: boolean;
          cancel_sale_mode?: string;
          close_cash_mode?: string;
          company_id?: string;
          created_at?: string;
          discount_mode?: string;
          fiscal_settings_mode?: string;
          id?: string;
          is_system?: boolean;
          manage_users_mode?: string;
          max_discount_percent?: number;
          name?: string;
          refund_sale_mode?: string;
          slug?: string;
        };
        Relationships: [
          {
            foreignKeyName: "company_roles_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      company_sale_counters: {
        Row: {
          company_id: string;
          next_number: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          next_number?: number;
          updated_at?: string;
        };
        Update: {
          company_id?: string;
          next_number?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "company_sale_counters_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: true;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      cost_centers: {
        Row: {
          active: boolean;
          company_id: string;
          created_at: string;
          id: string;
          name: string;
          type: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          company_id: string;
          created_at?: string;
          id?: string;
          name: string;
          type?: string;
        };
        Update: {
          active?: boolean;
          company_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cost_centers_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_credits: {
        Row: {
          balance: number;
          company_id: string;
          customer_key: string;
          customer_name: string;
          id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          balance?: number;
          company_id: string;
          customer_key: string;
          customer_name: string;
          id?: string;
          updated_at?: string;
        };
        Update: {
          balance?: number;
          company_id?: string;
          customer_key?: string;
          customer_name?: string;
          id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customer_credits_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_ledger: {
        Row: {
          amount: number;
          company_id: string;
          created_at: string;
          customer_id: string;
          description: string | null;
          due_date: string | null;
          id: string;
          kind: string;
          points: number;
          settled: boolean;
        };
        ComputedFields: never;
        Insert: {
          amount?: number;
          company_id: string;
          created_at?: string;
          customer_id: string;
          description?: string | null;
          due_date?: string | null;
          id?: string;
          kind: string;
          points?: number;
          settled?: boolean;
        };
        Update: {
          amount?: number;
          company_id?: string;
          created_at?: string;
          customer_id?: string;
          description?: string | null;
          due_date?: string | null;
          id?: string;
          kind?: string;
          points?: number;
          settled?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "customer_ledger_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "customer_ledger_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
        ];
      };
      customers: {
        Row: {
          active: boolean;
          address: string | null;
          anonymized_at: string | null;
          birth_date: string | null;
          cashback_balance: number;
          city: string | null;
          company_id: string;
          consent_marketing: boolean;
          consent_updated_at: string | null;
          created_at: string;
          credit_limit: number;
          deletion_reason: string | null;
          deletion_requested_at: string | null;
          delivery_notes: string | null;
          document: string | null;
          email: string | null;
          fiado_balance: number;
          full_name: string;
          id: string;
          legal_basis: string;
          neighborhood: string | null;
          phone: string | null;
          points_balance: number;
          preferences: string | null;
          retention_until: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          address?: string | null;
          anonymized_at?: string | null;
          birth_date?: string | null;
          cashback_balance?: number;
          city?: string | null;
          company_id: string;
          consent_marketing?: boolean;
          consent_updated_at?: string | null;
          created_at?: string;
          credit_limit?: number;
          deletion_reason?: string | null;
          deletion_requested_at?: string | null;
          delivery_notes?: string | null;
          document?: string | null;
          email?: string | null;
          fiado_balance?: number;
          full_name: string;
          id?: string;
          legal_basis?: string;
          neighborhood?: string | null;
          phone?: string | null;
          points_balance?: number;
          preferences?: string | null;
          retention_until?: string | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          address?: string | null;
          anonymized_at?: string | null;
          birth_date?: string | null;
          cashback_balance?: number;
          city?: string | null;
          company_id?: string;
          consent_marketing?: boolean;
          consent_updated_at?: string | null;
          created_at?: string;
          credit_limit?: number;
          deletion_reason?: string | null;
          deletion_requested_at?: string | null;
          delivery_notes?: string | null;
          document?: string | null;
          email?: string | null;
          fiado_balance?: number;
          full_name?: string;
          id?: string;
          legal_basis?: string;
          neighborhood?: string | null;
          phone?: string | null;
          points_balance?: number;
          preferences?: string | null;
          retention_until?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customers_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      discount_coupons: {
        Row: {
          active: boolean;
          code: string;
          company_id: string;
          created_at: string;
          description: string | null;
          discount_type: string;
          discount_value: number;
          expires_at: string | null;
          id: string;
          max_uses: number | null;
          min_order_value: number;
          used_count: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          code: string;
          company_id: string;
          created_at?: string;
          description?: string | null;
          discount_type?: string;
          discount_value?: number;
          expires_at?: string | null;
          id?: string;
          max_uses?: number | null;
          min_order_value?: number;
          used_count?: number;
        };
        Update: {
          active?: boolean;
          code?: string;
          company_id?: string;
          created_at?: string;
          description?: string | null;
          discount_type?: string;
          discount_value?: number;
          expires_at?: string | null;
          id?: string;
          max_uses?: number | null;
          min_order_value?: number;
          used_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: "discount_coupons_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      financial_entries: {
        Row: {
          amount: number;
          bank_account_id: string | null;
          category: string;
          company_id: string;
          competence_date: string | null;
          cost_center_id: string | null;
          created_at: string;
          description: string;
          document_number: string | null;
          due_date: string;
          expense_type: string;
          id: string;
          kind: string;
          notes: string | null;
          omnichannel_order_id: string | null;
          paid: boolean;
          paid_at: string | null;
          party_name: string | null;
          payment_method: string | null;
          reconciled: boolean;
          reconciled_at: string | null;
          reconciled_by: string | null;
          refund_id: string | null;
          sale_id: string | null;
          settled_amount: number;
          source: string | null;
          transfer_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount?: number;
          bank_account_id?: string | null;
          category?: string;
          company_id: string;
          competence_date?: string | null;
          cost_center_id?: string | null;
          created_at?: string;
          description: string;
          document_number?: string | null;
          due_date?: string;
          expense_type?: string;
          id?: string;
          kind?: string;
          notes?: string | null;
          omnichannel_order_id?: string | null;
          paid?: boolean;
          paid_at?: string | null;
          party_name?: string | null;
          payment_method?: string | null;
          reconciled?: boolean;
          reconciled_at?: string | null;
          reconciled_by?: string | null;
          refund_id?: string | null;
          sale_id?: string | null;
          settled_amount?: number;
          source?: string | null;
          transfer_id?: string | null;
        };
        Update: {
          amount?: number;
          bank_account_id?: string | null;
          category?: string;
          company_id?: string;
          competence_date?: string | null;
          cost_center_id?: string | null;
          created_at?: string;
          description?: string;
          document_number?: string | null;
          due_date?: string;
          expense_type?: string;
          id?: string;
          kind?: string;
          notes?: string | null;
          omnichannel_order_id?: string | null;
          paid?: boolean;
          paid_at?: string | null;
          party_name?: string | null;
          payment_method?: string | null;
          reconciled?: boolean;
          reconciled_at?: string | null;
          reconciled_by?: string | null;
          refund_id?: string | null;
          sale_id?: string | null;
          settled_amount?: number;
          source?: string | null;
          transfer_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "financial_entries_bank_account_id_fkey";
            columns: ["bank_account_id"];
            isOneToOne: false;
            referencedRelation: "bank_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "financial_entries_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "financial_entries_cost_center_id_fkey";
            columns: ["cost_center_id"];
            isOneToOne: false;
            referencedRelation: "cost_centers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "financial_entries_omnichannel_order_id_fkey";
            columns: ["omnichannel_order_id"];
            isOneToOne: false;
            referencedRelation: "omnichannel_orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "financial_entries_refund_id_fkey";
            columns: ["refund_id"];
            isOneToOne: false;
            referencedRelation: "sale_refunds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "financial_entries_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "financial_entries_transfer_id_fkey";
            columns: ["transfer_id"];
            isOneToOne: false;
            referencedRelation: "account_transfers";
            referencedColumns: ["id"];
          },
        ];
      };
      financial_settlements: {
        Row: {
          account_id: string | null;
          bank_account_id: string | null;
          card_receivable_id: string | null;
          company_id: string;
          discount_amount: number;
          financial_entry_id: string | null;
          fine_amount: number;
          id: string;
          interest_amount: number;
          is_transfer: boolean;
          net_settled_amount: number;
          notes: string | null;
          payment_method: string;
          principal_amount: number;
          settled_at: string;
          settled_by: string | null;
          settlement_key: string;
          supplier_payable_id: string | null;
          title_id: string;
          title_type: string;
          transfer_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          account_id?: string | null;
          bank_account_id?: string | null;
          card_receivable_id?: string | null;
          company_id: string;
          discount_amount?: number;
          financial_entry_id?: string | null;
          fine_amount?: number;
          id?: string;
          interest_amount?: number;
          is_transfer?: boolean;
          net_settled_amount?: number;
          notes?: string | null;
          payment_method?: string;
          principal_amount?: number;
          settled_at?: string;
          settled_by?: string | null;
          settlement_key: string;
          supplier_payable_id?: string | null;
          title_id: string;
          title_type: string;
          transfer_id?: string | null;
        };
        Update: {
          account_id?: string | null;
          bank_account_id?: string | null;
          card_receivable_id?: string | null;
          company_id?: string;
          discount_amount?: number;
          financial_entry_id?: string | null;
          fine_amount?: number;
          id?: string;
          interest_amount?: number;
          is_transfer?: boolean;
          net_settled_amount?: number;
          notes?: string | null;
          payment_method?: string;
          principal_amount?: number;
          settled_at?: string;
          settled_by?: string | null;
          settlement_key?: string;
          supplier_payable_id?: string | null;
          title_id?: string;
          title_type?: string;
          transfer_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "financial_settlements_bank_account_id_fkey";
            columns: ["bank_account_id"];
            isOneToOne: false;
            referencedRelation: "bank_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "financial_settlements_card_receivable_id_fkey";
            columns: ["card_receivable_id"];
            isOneToOne: false;
            referencedRelation: "card_receivables";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "financial_settlements_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "financial_settlements_financial_entry_id_fkey";
            columns: ["financial_entry_id"];
            isOneToOne: false;
            referencedRelation: "financial_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "financial_settlements_supplier_payable_id_fkey";
            columns: ["supplier_payable_id"];
            isOneToOne: false;
            referencedRelation: "supplier_payables";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "financial_settlements_transfer_id_fkey";
            columns: ["transfer_id"];
            isOneToOne: false;
            referencedRelation: "account_transfers";
            referencedColumns: ["id"];
          },
        ];
      };
      fiscal_document_events: {
        Row: {
          actor_user_id: string | null;
          company_id: string;
          created_at: string;
          document_id: string;
          event_type: string;
          id: string;
          new_status: string;
          previous_status: string | null;
          provider_protocol: string | null;
          raw_response: NonNullable<Json>;
          sefaz_code: string | null;
          sefaz_message: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor_user_id?: string | null;
          company_id: string;
          created_at?: string;
          document_id: string;
          event_type: string;
          id?: string;
          new_status: string;
          previous_status?: string | null;
          provider_protocol?: string | null;
          raw_response?: NonNullable<Json>;
          sefaz_code?: string | null;
          sefaz_message?: string | null;
        };
        Update: {
          actor_user_id?: string | null;
          company_id?: string;
          created_at?: string;
          document_id?: string;
          event_type?: string;
          id?: string;
          new_status?: string;
          previous_status?: string | null;
          provider_protocol?: string | null;
          raw_response?: NonNullable<Json>;
          sefaz_code?: string | null;
          sefaz_message?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "fiscal_document_events_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fiscal_document_events_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: false;
            referencedRelation: "fiscal_documents";
            referencedColumns: ["id"];
          },
        ];
      };
      fiscal_documents: {
        Row: {
          access_key: string | null;
          authorization_source: string;
          cancellation_pending: boolean;
          cancellation_pending_at: string | null;
          cancellation_pending_reason: string | null;
          cancellation_protocol: string | null;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          company_id: string;
          created_at: string;
          customer_document: string | null;
          customer_name: string | null;
          danfe_url: string | null;
          doc_model: string;
          doc_number: number;
          environment: string;
          id: string;
          idempotency_key: string | null;
          issued_at: string;
          protocol_number: string | null;
          provider_code: string;
          provider_document_id: string | null;
          rejection_code: string | null;
          rejection_message: string | null;
          rejection_reason: string | null;
          sale_id: string | null;
          series: number;
          status: string;
          total_amount: number;
          updated_at: string;
          verified_by_sefaz: boolean;
          xml_authorized: string | null;
          xml_cancellation: string | null;
        };
        ComputedFields: never;
        Insert: {
          access_key?: string | null;
          authorization_source?: string;
          cancellation_pending?: boolean;
          cancellation_pending_at?: string | null;
          cancellation_pending_reason?: string | null;
          cancellation_protocol?: string | null;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          company_id: string;
          created_at?: string;
          customer_document?: string | null;
          customer_name?: string | null;
          danfe_url?: string | null;
          doc_model: string;
          doc_number: number;
          environment?: string;
          id?: string;
          idempotency_key?: string | null;
          issued_at?: string;
          protocol_number?: string | null;
          provider_code?: string;
          provider_document_id?: string | null;
          rejection_code?: string | null;
          rejection_message?: string | null;
          rejection_reason?: string | null;
          sale_id?: string | null;
          series?: number;
          status?: string;
          total_amount?: number;
          updated_at?: string;
          verified_by_sefaz?: boolean;
          xml_authorized?: string | null;
          xml_cancellation?: string | null;
        };
        Update: {
          access_key?: string | null;
          authorization_source?: string;
          cancellation_pending?: boolean;
          cancellation_pending_at?: string | null;
          cancellation_pending_reason?: string | null;
          cancellation_protocol?: string | null;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          company_id?: string;
          created_at?: string;
          customer_document?: string | null;
          customer_name?: string | null;
          danfe_url?: string | null;
          doc_model?: string;
          doc_number?: number;
          environment?: string;
          id?: string;
          idempotency_key?: string | null;
          issued_at?: string;
          protocol_number?: string | null;
          provider_code?: string;
          provider_document_id?: string | null;
          rejection_code?: string | null;
          rejection_message?: string | null;
          rejection_reason?: string | null;
          sale_id?: string | null;
          series?: number;
          status?: string;
          total_amount?: number;
          updated_at?: string;
          verified_by_sefaz?: boolean;
          xml_authorized?: string | null;
          xml_cancellation?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "fiscal_documents_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fiscal_documents_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
        ];
      };
      fiscal_number_voids: {
        Row: {
          company_id: string;
          created_at: string;
          doc_model: string;
          end_number: number;
          environment: string;
          id: string;
          justification: string;
          protocol_number: string | null;
          requested_by: string | null;
          series: number;
          start_number: number;
          status: string;
          xml_void: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          doc_model: string;
          end_number: number;
          environment: string;
          id?: string;
          justification: string;
          protocol_number?: string | null;
          requested_by?: string | null;
          series: number;
          start_number: number;
          status?: string;
          xml_void?: string | null;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          doc_model?: string;
          end_number?: number;
          environment?: string;
          id?: string;
          justification?: string;
          protocol_number?: string | null;
          requested_by?: string | null;
          series?: number;
          start_number?: number;
          status?: string;
          xml_void?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "fiscal_number_voids_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      fiscal_providers: {
        Row: {
          adapter_registered: boolean;
          certificate_expires_at: string | null;
          certificate_thumbprint: string | null;
          company_id: string;
          created_at: string;
          display_name: string;
          emission_enabled: boolean;
          environment: string;
          homologation_evidence: string | null;
          homologation_verified: boolean;
          homologation_verified_at: string | null;
          homologation_verified_by: string | null;
          id: string;
          production_approved_at: string | null;
          production_approved_by: string | null;
          production_evidence: string | null;
          provider_code: string;
          provider_company_ref: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          adapter_registered?: boolean;
          certificate_expires_at?: string | null;
          certificate_thumbprint?: string | null;
          company_id: string;
          created_at?: string;
          display_name: string;
          emission_enabled?: boolean;
          environment?: string;
          homologation_evidence?: string | null;
          homologation_verified?: boolean;
          homologation_verified_at?: string | null;
          homologation_verified_by?: string | null;
          id?: string;
          production_approved_at?: string | null;
          production_approved_by?: string | null;
          production_evidence?: string | null;
          provider_code: string;
          provider_company_ref?: string | null;
          updated_at?: string;
        };
        Update: {
          adapter_registered?: boolean;
          certificate_expires_at?: string | null;
          certificate_thumbprint?: string | null;
          company_id?: string;
          created_at?: string;
          display_name?: string;
          emission_enabled?: boolean;
          environment?: string;
          homologation_evidence?: string | null;
          homologation_verified?: boolean;
          homologation_verified_at?: string | null;
          homologation_verified_by?: string | null;
          id?: string;
          production_approved_at?: string | null;
          production_approved_by?: string | null;
          production_evidence?: string | null;
          provider_code?: string;
          provider_company_ref?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fiscal_providers_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      fiscal_secrets: {
        Row: {
          company_id: string;
          created_at: string;
          nfce_csc_id: string | null;
          nfce_csc_token: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          nfce_csc_id?: string | null;
          nfce_csc_token?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          nfce_csc_id?: string | null;
          nfce_csc_token?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "fiscal_secrets_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: true;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      fiscal_settings: {
        Row: {
          accountant_crc: string | null;
          accountant_name: string | null;
          accountant_validated: boolean;
          active_provider_code: string;
          cert_expires_at: string | null;
          cert_status: string;
          cert_subject: string | null;
          cert_thumbprint: string | null;
          city_ibge_code: string | null;
          cnpj: string | null;
          company_id: string;
          environment: string;
          fiscal_address: NonNullable<Json>;
          fiscal_enabled: boolean;
          ie: string | null;
          im: string | null;
          legal_name: string | null;
          neighborhood: string | null;
          nfce_csc_id: string | null;
          nfce_csc_token: string | null;
          nfce_enabled: boolean;
          nfce_next_number: number;
          nfce_series: number;
          nfe_enabled: boolean;
          nfe_next_number: number;
          nfe_series: number;
          production_approved: boolean;
          production_approved_at: string | null;
          production_approved_by: string | null;
          provider: string;
          provider_token_hint: string | null;
          street: string | null;
          street_number: string | null;
          tax_regime: string;
          trade_name: string | null;
          uf: string;
          updated_at: string;
          zip_code: string | null;
        };
        ComputedFields: never;
        Insert: {
          accountant_crc?: string | null;
          accountant_name?: string | null;
          accountant_validated?: boolean;
          active_provider_code?: string;
          cert_expires_at?: string | null;
          cert_status?: string;
          cert_subject?: string | null;
          cert_thumbprint?: string | null;
          city_ibge_code?: string | null;
          cnpj?: string | null;
          company_id: string;
          environment?: string;
          fiscal_address?: NonNullable<Json>;
          fiscal_enabled?: boolean;
          ie?: string | null;
          im?: string | null;
          legal_name?: string | null;
          neighborhood?: string | null;
          nfce_csc_id?: string | null;
          nfce_csc_token?: string | null;
          nfce_enabled?: boolean;
          nfce_next_number?: number;
          nfce_series?: number;
          nfe_enabled?: boolean;
          nfe_next_number?: number;
          nfe_series?: number;
          production_approved?: boolean;
          production_approved_at?: string | null;
          production_approved_by?: string | null;
          provider?: string;
          provider_token_hint?: string | null;
          street?: string | null;
          street_number?: string | null;
          tax_regime?: string;
          trade_name?: string | null;
          uf?: string;
          updated_at?: string;
          zip_code?: string | null;
        };
        Update: {
          accountant_crc?: string | null;
          accountant_name?: string | null;
          accountant_validated?: boolean;
          active_provider_code?: string;
          cert_expires_at?: string | null;
          cert_status?: string;
          cert_subject?: string | null;
          cert_thumbprint?: string | null;
          city_ibge_code?: string | null;
          cnpj?: string | null;
          company_id?: string;
          environment?: string;
          fiscal_address?: NonNullable<Json>;
          fiscal_enabled?: boolean;
          ie?: string | null;
          im?: string | null;
          legal_name?: string | null;
          neighborhood?: string | null;
          nfce_csc_id?: string | null;
          nfce_csc_token?: string | null;
          nfce_enabled?: boolean;
          nfce_next_number?: number;
          nfce_series?: number;
          nfe_enabled?: boolean;
          nfe_next_number?: number;
          nfe_series?: number;
          production_approved?: boolean;
          production_approved_at?: string | null;
          production_approved_by?: string | null;
          provider?: string;
          provider_token_hint?: string | null;
          street?: string | null;
          street_number?: string | null;
          tax_regime?: string;
          trade_name?: string | null;
          uf?: string;
          updated_at?: string;
          zip_code?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "fiscal_settings_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: true;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      gift_cards: {
        Row: {
          active: boolean;
          code: string;
          company_id: string;
          created_at: string;
          current_balance: number;
          customer_name: string | null;
          expires_at: string | null;
          id: string;
          initial_balance: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          code: string;
          company_id: string;
          created_at?: string;
          current_balance: number;
          customer_name?: string | null;
          expires_at?: string | null;
          id?: string;
          initial_balance: number;
        };
        Update: {
          active?: boolean;
          code?: string;
          company_id?: string;
          created_at?: string;
          current_balance?: number;
          customer_name?: string | null;
          expires_at?: string | null;
          id?: string;
          initial_balance?: number;
        };
        Relationships: [
          {
            foreignKeyName: "gift_cards_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      hardware_profiles: {
        Row: {
          company_id: string;
          drawer_enabled: boolean;
          drawer_escpos_hex: string;
          drawer_open_on_cash: boolean;
          scale_barcode_mode: string;
          scale_baud_rate: number;
          scale_enabled: boolean;
          scale_protocol: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          drawer_enabled?: boolean;
          drawer_escpos_hex?: string;
          drawer_open_on_cash?: boolean;
          scale_barcode_mode?: string;
          scale_baud_rate?: number;
          scale_enabled?: boolean;
          scale_protocol?: string;
          updated_at?: string;
        };
        Update: {
          company_id?: string;
          drawer_enabled?: boolean;
          drawer_escpos_hex?: string;
          drawer_open_on_cash?: boolean;
          scale_barcode_mode?: string;
          scale_baud_rate?: number;
          scale_enabled?: boolean;
          scale_protocol?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "hardware_profiles_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: true;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      integration_connections: {
        Row: {
          active: boolean;
          category: string;
          company_id: string;
          config: NonNullable<Json>;
          display_name: string;
          id: string;
          last_sync_at: string | null;
          last_sync_status: string | null;
          provider: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          category: string;
          company_id: string;
          config?: NonNullable<Json>;
          display_name: string;
          id?: string;
          last_sync_at?: string | null;
          last_sync_status?: string | null;
          provider: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          category?: string;
          company_id?: string;
          config?: NonNullable<Json>;
          display_name?: string;
          id?: string;
          last_sync_at?: string | null;
          last_sync_status?: string | null;
          provider?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "integration_connections_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      integration_outbox_deliveries: {
        Row: {
          attempts: number;
          company_id: string;
          created_at: string;
          delivered_at: string | null;
          endpoint_id: string;
          id: string;
          last_error: string | null;
          last_error_code: string | null;
          last_response_status: number | null;
          lock_expires_at: string | null;
          locked_at: string | null;
          locked_by: string | null;
          max_attempts: number;
          next_retry_at: string;
          outbox_event_id: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          company_id: string;
          created_at?: string;
          delivered_at?: string | null;
          endpoint_id: string;
          id?: string;
          last_error?: string | null;
          last_error_code?: string | null;
          last_response_status?: number | null;
          lock_expires_at?: string | null;
          locked_at?: string | null;
          locked_by?: string | null;
          max_attempts?: number;
          next_retry_at?: string;
          outbox_event_id: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          attempts?: number;
          company_id?: string;
          created_at?: string;
          delivered_at?: string | null;
          endpoint_id?: string;
          id?: string;
          last_error?: string | null;
          last_error_code?: string | null;
          last_response_status?: number | null;
          lock_expires_at?: string | null;
          locked_at?: string | null;
          locked_by?: string | null;
          max_attempts?: number;
          next_retry_at?: string;
          outbox_event_id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "integration_outbox_deliveries_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "integration_outbox_deliveries_endpoint_id_fkey";
            columns: ["endpoint_id"];
            isOneToOne: false;
            referencedRelation: "webhook_endpoints";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "integration_outbox_deliveries_outbox_event_id_fkey";
            columns: ["outbox_event_id"];
            isOneToOne: false;
            referencedRelation: "integration_outbox_events";
            referencedColumns: ["id"];
          },
        ];
      };
      integration_outbox_events: {
        Row: {
          aggregate_id: string;
          aggregate_type: string;
          attempts: number;
          company_id: string;
          created_at: string;
          delivered_at: string | null;
          event_sequence: number;
          event_type: string;
          id: string;
          last_error: string | null;
          max_attempts: number;
          next_retry_at: string;
          no_subscriber_since: string | null;
          payload: NonNullable<Json>;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          aggregate_id: string;
          aggregate_type: string;
          attempts?: number;
          company_id: string;
          created_at?: string;
          delivered_at?: string | null;
          event_sequence?: never;
          event_type: string;
          id?: string;
          last_error?: string | null;
          max_attempts?: number;
          next_retry_at?: string;
          no_subscriber_since?: string | null;
          payload?: NonNullable<Json>;
          status?: string;
          updated_at?: string;
        };
        Update: {
          aggregate_id?: string;
          aggregate_type?: string;
          attempts?: number;
          company_id?: string;
          created_at?: string;
          delivered_at?: string | null;
          event_sequence?: never;
          event_type?: string;
          id?: string;
          last_error?: string | null;
          max_attempts?: number;
          next_retry_at?: string;
          no_subscriber_since?: string | null;
          payload?: NonNullable<Json>;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "integration_outbox_events_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      loyalty_ledger: {
        Row: {
          cashback_delta: number;
          company_id: string;
          coupon_code: string | null;
          created_at: string;
          customer_id: string;
          entry_type: string;
          id: string;
          ledger_key: string;
          points_delta: number;
          sale_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          cashback_delta?: number;
          company_id: string;
          coupon_code?: string | null;
          created_at?: string;
          customer_id: string;
          entry_type: string;
          id?: string;
          ledger_key: string;
          points_delta?: number;
          sale_id?: string | null;
        };
        Update: {
          cashback_delta?: number;
          company_id?: string;
          coupon_code?: string | null;
          created_at?: string;
          customer_id?: string;
          entry_type?: string;
          id?: string;
          ledger_key?: string;
          points_delta?: number;
          sale_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "loyalty_ledger_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "loyalty_ledger_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "loyalty_ledger_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
        ];
      };
      offline_authorizations: {
        Row: {
          company_id: string;
          created_at: string;
          expires_at: string;
          issued_at: string;
          jti: string;
          key_id: string;
          limits: NonNullable<Json>;
          permissions: NonNullable<Json>;
          revoked_at: string | null;
          revoked_reason: string | null;
          signature: string;
          terminal_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          expires_at: string;
          issued_at?: string;
          jti?: string;
          key_id?: string;
          limits?: NonNullable<Json>;
          permissions?: NonNullable<Json>;
          revoked_at?: string | null;
          revoked_reason?: string | null;
          signature: string;
          terminal_id: string;
          user_id: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          expires_at?: string;
          issued_at?: string;
          jti?: string;
          key_id?: string;
          limits?: NonNullable<Json>;
          permissions?: NonNullable<Json>;
          revoked_at?: string | null;
          revoked_reason?: string | null;
          signature?: string;
          terminal_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "offline_authorizations_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      offline_stock_divergences: {
        Row: {
          central_stock_at_sync: number;
          client_operation_id: string;
          company_id: string;
          created_at: string;
          expected_local_stock: number | null;
          id: string;
          product_id: string | null;
          product_name: string;
          resolution_notes: string | null;
          resolution_status: string;
          resolved_at: string | null;
          resolved_by: string | null;
          sale_id: string | null;
          sold_offline_qty: number;
          terminal_id: string;
        };
        ComputedFields: never;
        Insert: {
          central_stock_at_sync: number;
          client_operation_id: string;
          company_id: string;
          created_at?: string;
          expected_local_stock?: number | null;
          id?: string;
          product_id?: string | null;
          product_name: string;
          resolution_notes?: string | null;
          resolution_status?: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          sale_id?: string | null;
          sold_offline_qty: number;
          terminal_id: string;
        };
        Update: {
          central_stock_at_sync?: number;
          client_operation_id?: string;
          company_id?: string;
          created_at?: string;
          expected_local_stock?: number | null;
          id?: string;
          product_id?: string | null;
          product_name?: string;
          resolution_notes?: string | null;
          resolution_status?: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          sale_id?: string | null;
          sold_offline_qty?: number;
          terminal_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "offline_stock_divergences_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offline_stock_divergences_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offline_stock_divergences_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_inventory_valuation";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "offline_stock_divergences_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_product_availability";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "offline_stock_divergences_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
        ];
      };
      offline_sync_logs: {
        Row: {
          client_operation_id: string;
          company_id: string;
          conflict_details: string | null;
          created_at: string;
          id: string;
          operation_type: string;
          payload: NonNullable<Json>;
          resolution_status: string;
          resolved_at: string | null;
          resolved_by: string | null;
          status: string;
          terminal_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_operation_id: string;
          company_id: string;
          conflict_details?: string | null;
          created_at?: string;
          id?: string;
          operation_type?: string;
          payload: NonNullable<Json>;
          resolution_status?: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: string;
          terminal_id: string;
        };
        Update: {
          client_operation_id?: string;
          company_id?: string;
          conflict_details?: string | null;
          created_at?: string;
          id?: string;
          operation_type?: string;
          payload?: NonNullable<Json>;
          resolution_status?: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: string;
          terminal_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "offline_sync_logs_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      offline_terminals: {
        Row: {
          app_version: string | null;
          company_id: string;
          created_at: string;
          hostname: string | null;
          id: string;
          last_online_at: string;
          local_schema_version: number;
          max_offline_hours: number;
          max_offline_sales: number;
          reserved_stock_buffer: number;
          status: string;
          terminal_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          app_version?: string | null;
          company_id: string;
          created_at?: string;
          hostname?: string | null;
          id?: string;
          last_online_at?: string;
          local_schema_version?: number;
          max_offline_hours?: number;
          max_offline_sales?: number;
          reserved_stock_buffer?: number;
          status?: string;
          terminal_id: string;
          updated_at?: string;
        };
        Update: {
          app_version?: string | null;
          company_id?: string;
          created_at?: string;
          hostname?: string | null;
          id?: string;
          last_online_at?: string;
          local_schema_version?: number;
          max_offline_hours?: number;
          max_offline_sales?: number;
          reserved_stock_buffer?: number;
          status?: string;
          terminal_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "offline_terminals_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      offline_verification_keys: {
        Row: {
          active: boolean;
          created_at: string;
          kid: string;
          public_jwk: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          kid: string;
          public_jwk: NonNullable<Json>;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          kid?: string;
          public_jwk?: NonNullable<Json>;
        };
        Relationships: [];
      };
      omnichannel_order_history: {
        Row: {
          actor: string;
          company_id: string;
          created_at: string;
          dimension: string;
          id: string;
          new_dimensions: Json | null;
          new_status: string;
          order_id: string;
          previous_dimensions: Json | null;
          previous_status: string | null;
          reason: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor?: string;
          company_id: string;
          created_at?: string;
          dimension?: string;
          id?: string;
          new_dimensions?: Json | null;
          new_status: string;
          order_id: string;
          previous_dimensions?: Json | null;
          previous_status?: string | null;
          reason?: string | null;
        };
        Update: {
          actor?: string;
          company_id?: string;
          created_at?: string;
          dimension?: string;
          id?: string;
          new_dimensions?: Json | null;
          new_status?: string;
          order_id?: string;
          previous_dimensions?: Json | null;
          previous_status?: string | null;
          reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "omnichannel_order_history_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "omnichannel_order_history_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "omnichannel_orders";
            referencedColumns: ["id"];
          },
        ];
      };
      omnichannel_order_items: {
        Row: {
          cancelled_quantity: number;
          company_id: string;
          cost_price: number | null;
          discount_amount: number;
          id: string;
          order_id: string;
          product_id: string;
          product_name: string;
          quantity: number;
          sku: string | null;
          total_price: number;
          unit: string;
          unit_price: number;
        };
        ComputedFields: never;
        Insert: {
          cancelled_quantity?: number;
          company_id: string;
          cost_price?: number | null;
          discount_amount?: number;
          id?: string;
          order_id: string;
          product_id: string;
          product_name: string;
          quantity: number;
          sku?: string | null;
          total_price?: number;
          unit?: string;
          unit_price?: number;
        };
        Update: {
          cancelled_quantity?: number;
          company_id?: string;
          cost_price?: number | null;
          discount_amount?: number;
          id?: string;
          order_id?: string;
          product_id?: string;
          product_name?: string;
          quantity?: number;
          sku?: string | null;
          total_price?: number;
          unit?: string;
          unit_price?: number;
        };
        Relationships: [
          {
            foreignKeyName: "omnichannel_order_items_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "omnichannel_order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "omnichannel_orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "omnichannel_order_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "omnichannel_order_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_inventory_valuation";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "omnichannel_order_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_product_availability";
            referencedColumns: ["product_id"];
          },
        ];
      };
      omnichannel_orders: {
        Row: {
          channel: string;
          company_id: string;
          created_at: string;
          customer_document: string | null;
          customer_email: string | null;
          customer_name: string;
          customer_phone: string | null;
          delivery_address: NonNullable<Json>;
          delivery_status: string;
          discount_amount: number;
          external_order_id: string;
          id: string;
          integration_provider: string;
          metadata: NonNullable<Json>;
          notes: string | null;
          order_number: number;
          order_status: string;
          paid_amount: number;
          payment_confirmation_source: string | null;
          payment_confirmed_at: string | null;
          payment_evidence: Json | null;
          payment_method: string;
          payment_status: string;
          refund_pending_amount: number;
          refunded_amount: number;
          request_hash: string | null;
          shipping_amount: number;
          stock_status: string;
          subtotal: number;
          total_amount: number;
          updated_at: string;
          omnichannel_dimensions: Json | null;
          omnichannel_order_response: Json | null;
        };
        ComputedFields: "omnichannel_dimensions" | "omnichannel_order_response";
        Insert: {
          channel?: string;
          company_id: string;
          created_at?: string;
          customer_document?: string | null;
          customer_email?: string | null;
          customer_name: string;
          customer_phone?: string | null;
          delivery_address?: NonNullable<Json>;
          delivery_status?: string;
          discount_amount?: number;
          external_order_id: string;
          id?: string;
          integration_provider?: string;
          metadata?: NonNullable<Json>;
          notes?: string | null;
          order_number?: number;
          order_status?: string;
          paid_amount?: number;
          payment_confirmation_source?: string | null;
          payment_confirmed_at?: string | null;
          payment_evidence?: Json | null;
          payment_method?: string;
          payment_status?: string;
          refund_pending_amount?: number;
          refunded_amount?: number;
          request_hash?: string | null;
          shipping_amount?: number;
          stock_status?: string;
          subtotal?: number;
          total_amount?: number;
          updated_at?: string;
        };
        Update: {
          channel?: string;
          company_id?: string;
          created_at?: string;
          customer_document?: string | null;
          customer_email?: string | null;
          customer_name?: string;
          customer_phone?: string | null;
          delivery_address?: NonNullable<Json>;
          delivery_status?: string;
          discount_amount?: number;
          external_order_id?: string;
          id?: string;
          integration_provider?: string;
          metadata?: NonNullable<Json>;
          notes?: string | null;
          order_number?: number;
          order_status?: string;
          paid_amount?: number;
          payment_confirmation_source?: string | null;
          payment_confirmed_at?: string | null;
          payment_evidence?: Json | null;
          payment_method?: string;
          payment_status?: string;
          refund_pending_amount?: number;
          refunded_amount?: number;
          request_hash?: string | null;
          shipping_amount?: number;
          stock_status?: string;
          subtotal?: number;
          total_amount?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "omnichannel_orders_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_fee_configs: {
        Row: {
          company_id: string;
          extra_installment_percent: number;
          fee_percent: number;
          id: string;
          payment_method: string;
          settlement_days: number;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          extra_installment_percent?: number;
          fee_percent?: number;
          id?: string;
          payment_method: string;
          settlement_days?: number;
        };
        Update: {
          company_id?: string;
          extra_installment_percent?: number;
          fee_percent?: number;
          id?: string;
          payment_method?: string;
          settlement_days?: number;
        };
        Relationships: [
          {
            foreignKeyName: "payment_fee_configs_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_providers: {
        Row: {
          auto_confirm_enabled: boolean;
          company_id: string;
          created_at: string;
          display_name: string;
          environment: string;
          id: string;
          provider_code: string;
          receiver_account_id: string | null;
          supported_methods: string[];
          updated_at: string;
          webhook_secret_hash: string | null;
        };
        ComputedFields: never;
        Insert: {
          auto_confirm_enabled?: boolean;
          company_id: string;
          created_at?: string;
          display_name: string;
          environment?: string;
          id?: string;
          provider_code: string;
          receiver_account_id?: string | null;
          supported_methods?: string[];
          updated_at?: string;
          webhook_secret_hash?: string | null;
        };
        Update: {
          auto_confirm_enabled?: boolean;
          company_id?: string;
          created_at?: string;
          display_name?: string;
          environment?: string;
          id?: string;
          provider_code?: string;
          receiver_account_id?: string | null;
          supported_methods?: string[];
          updated_at?: string;
          webhook_secret_hash?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payment_providers_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_reconciliations: {
        Row: {
          channel: string;
          company_id: string;
          created_at: string;
          id: string;
          notes: string | null;
          period_end: string;
          period_start: string;
          reconciled_by: string | null;
          status: string;
          total_card_receivables: number;
          total_charges_generated: number;
          total_divergences: number;
          total_fees: number;
          total_payments_confirmed: number;
          total_refunds: number;
          total_sales_recorded: number;
        };
        ComputedFields: never;
        Insert: {
          channel?: string;
          company_id: string;
          created_at?: string;
          id?: string;
          notes?: string | null;
          period_end: string;
          period_start: string;
          reconciled_by?: string | null;
          status?: string;
          total_card_receivables?: number;
          total_charges_generated?: number;
          total_divergences?: number;
          total_fees?: number;
          total_payments_confirmed?: number;
          total_refunds?: number;
          total_sales_recorded?: number;
        };
        Update: {
          channel?: string;
          company_id?: string;
          created_at?: string;
          id?: string;
          notes?: string | null;
          period_end?: string;
          period_start?: string;
          reconciled_by?: string | null;
          status?: string;
          total_card_receivables?: number;
          total_charges_generated?: number;
          total_divergences?: number;
          total_fees?: number;
          total_payments_confirmed?: number;
          total_refunds?: number;
          total_sales_recorded?: number;
        };
        Relationships: [
          {
            foreignKeyName: "payment_reconciliations_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_refunds: {
        Row: {
          amount: number;
          authorized_by: string | null;
          company_id: string;
          completed_at: string | null;
          created_at: string;
          id: string;
          idempotency_key: string;
          provider_refund_id: string | null;
          reason: string;
          status: string;
          transaction_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          authorized_by?: string | null;
          company_id: string;
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          idempotency_key: string;
          provider_refund_id?: string | null;
          reason: string;
          status?: string;
          transaction_id: string;
        };
        Update: {
          amount?: number;
          authorized_by?: string | null;
          company_id?: string;
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          idempotency_key?: string;
          provider_refund_id?: string | null;
          reason?: string;
          status?: string;
          transaction_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_refunds_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_refunds_transaction_id_fkey";
            columns: ["transaction_id"];
            isOneToOne: false;
            referencedRelation: "payment_transactions";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_state_history: {
        Row: {
          company_id: string;
          created_at: string;
          id: string;
          new_status: string;
          notes: string | null;
          pix_charge_id: string | null;
          previous_status: string | null;
          provider_event_id: string | null;
          source: string;
          transaction_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          id?: string;
          new_status: string;
          notes?: string | null;
          pix_charge_id?: string | null;
          previous_status?: string | null;
          provider_event_id?: string | null;
          source?: string;
          transaction_id?: string | null;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          id?: string;
          new_status?: string;
          notes?: string | null;
          pix_charge_id?: string | null;
          previous_status?: string | null;
          provider_event_id?: string | null;
          source?: string;
          transaction_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payment_state_history_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_state_history_pix_charge_id_fkey";
            columns: ["pix_charge_id"];
            isOneToOne: false;
            referencedRelation: "pix_charges";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_state_history_transaction_id_fkey";
            columns: ["transaction_id"];
            isOneToOne: false;
            referencedRelation: "payment_transactions";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_transactions: {
        Row: {
          capture_mode: string;
          card_brand: string | null;
          card_last4: string | null;
          change_given: number;
          channel: string;
          company_id: string;
          created_at: string;
          currency: string;
          expected_settlement_date: string | null;
          fee_amount: number;
          gross_amount: number;
          id: string;
          installments: number;
          net_amount: number;
          omnichannel_order_id: string | null;
          payment_method: string;
          pix_charge_id: string | null;
          provider_code: string | null;
          provider_tx_id: string | null;
          refunded_amount: number;
          sale_id: string | null;
          state_version: number;
          status: string;
          updated_at: string;
          verified_by_provider: boolean;
        };
        ComputedFields: never;
        Insert: {
          capture_mode?: string;
          card_brand?: string | null;
          card_last4?: string | null;
          change_given?: number;
          channel?: string;
          company_id: string;
          created_at?: string;
          currency?: string;
          expected_settlement_date?: string | null;
          fee_amount?: number;
          gross_amount: number;
          id?: string;
          installments?: number;
          net_amount?: number;
          omnichannel_order_id?: string | null;
          payment_method: string;
          pix_charge_id?: string | null;
          provider_code?: string | null;
          provider_tx_id?: string | null;
          refunded_amount?: number;
          sale_id?: string | null;
          state_version?: number;
          status?: string;
          updated_at?: string;
          verified_by_provider?: boolean;
        };
        Update: {
          capture_mode?: string;
          card_brand?: string | null;
          card_last4?: string | null;
          change_given?: number;
          channel?: string;
          company_id?: string;
          created_at?: string;
          currency?: string;
          expected_settlement_date?: string | null;
          fee_amount?: number;
          gross_amount?: number;
          id?: string;
          installments?: number;
          net_amount?: number;
          omnichannel_order_id?: string | null;
          payment_method?: string;
          pix_charge_id?: string | null;
          provider_code?: string | null;
          provider_tx_id?: string | null;
          refunded_amount?: number;
          sale_id?: string | null;
          state_version?: number;
          status?: string;
          updated_at?: string;
          verified_by_provider?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "payment_transactions_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_transactions_omnichannel_order_id_fkey";
            columns: ["omnichannel_order_id"];
            isOneToOne: false;
            referencedRelation: "omnichannel_orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_transactions_pix_charge_id_fkey";
            columns: ["pix_charge_id"];
            isOneToOne: false;
            referencedRelation: "pix_charges";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_transactions_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_webhook_events: {
        Row: {
          company_id: string | null;
          created_at: string;
          event_type: string;
          id: string;
          processed_at: string | null;
          processing_status: string;
          provider_code: string;
          provider_event_id: string;
          raw_payload: NonNullable<Json>;
          rejection_reason: string | null;
          scope: string;
          signature_valid: boolean;
          verified_independently: boolean;
        };
        ComputedFields: never;
        Insert: {
          company_id?: string | null;
          created_at?: string;
          event_type: string;
          id?: string;
          processed_at?: string | null;
          processing_status?: string;
          provider_code: string;
          provider_event_id: string;
          raw_payload?: NonNullable<Json>;
          rejection_reason?: string | null;
          scope?: string;
          signature_valid?: boolean;
          verified_independently?: boolean;
        };
        Update: {
          company_id?: string | null;
          created_at?: string;
          event_type?: string;
          id?: string;
          processed_at?: string | null;
          processing_status?: string;
          provider_code?: string;
          provider_event_id?: string;
          raw_payload?: NonNullable<Json>;
          rejection_reason?: string | null;
          scope?: string;
          signature_valid?: boolean;
          verified_independently?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "payment_webhook_events_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      pix_charges: {
        Row: {
          amount: number;
          channel: string;
          company_id: string;
          confirmed_amount: number | null;
          copy_paste: string;
          created_at: string;
          currency: string;
          divergence_amount: number;
          divergence_reason: string | null;
          expires_at: string;
          id: string;
          paid_at: string | null;
          payer_document: string | null;
          payer_name: string | null;
          provider: string;
          provider_charge_id: string | null;
          provider_code: string;
          qr_code_base64: string | null;
          sale_id: string | null;
          state_version: number;
          status: string;
          txid: string;
          verified_by_provider: boolean;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          channel?: string;
          company_id: string;
          confirmed_amount?: number | null;
          copy_paste: string;
          created_at?: string;
          currency?: string;
          divergence_amount?: number;
          divergence_reason?: string | null;
          expires_at: string;
          id?: string;
          paid_at?: string | null;
          payer_document?: string | null;
          payer_name?: string | null;
          provider?: string;
          provider_charge_id?: string | null;
          provider_code?: string;
          qr_code_base64?: string | null;
          sale_id?: string | null;
          state_version?: number;
          status?: string;
          txid: string;
          verified_by_provider?: boolean;
        };
        Update: {
          amount?: number;
          channel?: string;
          company_id?: string;
          confirmed_amount?: number | null;
          copy_paste?: string;
          created_at?: string;
          currency?: string;
          divergence_amount?: number;
          divergence_reason?: string | null;
          expires_at?: string;
          id?: string;
          paid_at?: string | null;
          payer_document?: string | null;
          payer_name?: string | null;
          provider?: string;
          provider_charge_id?: string | null;
          provider_code?: string;
          qr_code_base64?: string | null;
          sale_id?: string | null;
          state_version?: number;
          status?: string;
          txid?: string;
          verified_by_provider?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "pix_charges_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pix_charges_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
        ];
      };
      platform_staff: {
        Row: {
          active: boolean;
          created_at: string;
          granted_by: string | null;
          mfa_enforced: boolean;
          notes: string | null;
          platform_role: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          granted_by?: string | null;
          mfa_enforced?: boolean;
          notes?: string | null;
          platform_role: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          granted_by?: string | null;
          mfa_enforced?: boolean;
          notes?: string | null;
          platform_role?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      product_barcodes: {
        Row: {
          barcode: string;
          company_id: string;
          created_at: string;
          id: string;
          label: string | null;
          product_id: string;
        };
        ComputedFields: never;
        Insert: {
          barcode: string;
          company_id: string;
          created_at?: string;
          id?: string;
          label?: string | null;
          product_id: string;
        };
        Update: {
          barcode?: string;
          company_id?: string;
          created_at?: string;
          id?: string;
          label?: string | null;
          product_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_barcodes_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_barcodes_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_barcodes_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_inventory_valuation";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "product_barcodes_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_product_availability";
            referencedColumns: ["product_id"];
          },
        ];
      };
      product_batches: {
        Row: {
          batch_number: string;
          company_id: string;
          created_at: string;
          expiration_date: string | null;
          id: string;
          product_id: string;
          quantity: number;
        };
        ComputedFields: never;
        Insert: {
          batch_number: string;
          company_id: string;
          created_at?: string;
          expiration_date?: string | null;
          id?: string;
          product_id: string;
          quantity?: number;
        };
        Update: {
          batch_number?: string;
          company_id?: string;
          created_at?: string;
          expiration_date?: string | null;
          id?: string;
          product_id?: string;
          quantity?: number;
        };
        Relationships: [
          {
            foreignKeyName: "product_batches_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_batches_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_batches_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_inventory_valuation";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "product_batches_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_product_availability";
            referencedColumns: ["product_id"];
          },
        ];
      };
      product_brands: {
        Row: {
          active: boolean;
          company_id: string;
          created_at: string;
          id: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          company_id: string;
          created_at?: string;
          id?: string;
          name: string;
        };
        Update: {
          active?: boolean;
          company_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_brands_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      product_categories: {
        Row: {
          active: boolean;
          company_id: string;
          created_at: string;
          id: string;
          name: string;
          parent_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          company_id: string;
          created_at?: string;
          id?: string;
          name: string;
          parent_id?: string | null;
        };
        Update: {
          active?: boolean;
          company_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          parent_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "product_categories_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_categories_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "product_categories";
            referencedColumns: ["id"];
          },
        ];
      };
      product_external_mappings: {
        Row: {
          channel_price: number | null;
          company_id: string;
          created_at: string;
          external_product_id: string;
          external_sku: string | null;
          id: string;
          integration_provider: string;
          last_synced_at: string;
          product_id: string;
          variant_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          channel_price?: number | null;
          company_id: string;
          created_at?: string;
          external_product_id: string;
          external_sku?: string | null;
          id?: string;
          integration_provider?: string;
          last_synced_at?: string;
          product_id: string;
          variant_id?: string | null;
        };
        Update: {
          channel_price?: number | null;
          company_id?: string;
          created_at?: string;
          external_product_id?: string;
          external_sku?: string | null;
          id?: string;
          integration_provider?: string;
          last_synced_at?: string;
          product_id?: string;
          variant_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "product_external_mappings_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_external_mappings_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_external_mappings_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_inventory_valuation";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "product_external_mappings_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_product_availability";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "product_external_mappings_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      product_fiscal_profiles: {
        Row: {
          cest: string | null;
          cfop_internal: string;
          cfop_interstate: string;
          cofins_cst: string;
          company_id: string;
          csosn: string | null;
          cst_icms: string | null;
          icms_rate: number;
          id: string;
          ncm: string;
          origin_code: number;
          pis_cst: string;
          product_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cest?: string | null;
          cfop_internal?: string;
          cfop_interstate?: string;
          cofins_cst?: string;
          company_id: string;
          csosn?: string | null;
          cst_icms?: string | null;
          icms_rate?: number;
          id?: string;
          ncm?: string;
          origin_code?: number;
          pis_cst?: string;
          product_id: string;
          updated_at?: string;
        };
        Update: {
          cest?: string | null;
          cfop_internal?: string;
          cfop_interstate?: string;
          cofins_cst?: string;
          company_id?: string;
          csosn?: string | null;
          cst_icms?: string | null;
          icms_rate?: number;
          id?: string;
          ncm?: string;
          origin_code?: number;
          pis_cst?: string;
          product_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_fiscal_profiles_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_fiscal_profiles_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_fiscal_profiles_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_inventory_valuation";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "product_fiscal_profiles_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_product_availability";
            referencedColumns: ["product_id"];
          },
        ];
      };
      product_price_history: {
        Row: {
          changed_by: string | null;
          company_id: string;
          created_at: string;
          id: string;
          new_cost: number | null;
          new_price: number | null;
          old_cost: number | null;
          old_price: number | null;
          product_id: string;
        };
        ComputedFields: never;
        Insert: {
          changed_by?: string | null;
          company_id: string;
          created_at?: string;
          id?: string;
          new_cost?: number | null;
          new_price?: number | null;
          old_cost?: number | null;
          old_price?: number | null;
          product_id: string;
        };
        Update: {
          changed_by?: string | null;
          company_id?: string;
          created_at?: string;
          id?: string;
          new_cost?: number | null;
          new_price?: number | null;
          old_cost?: number | null;
          old_price?: number | null;
          product_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_price_history_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_price_history_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_price_history_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_inventory_valuation";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "product_price_history_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_product_availability";
            referencedColumns: ["product_id"];
          },
        ];
      };
      product_variants: {
        Row: {
          active: boolean;
          barcode: string | null;
          company_id: string;
          created_at: string;
          id: string;
          name: string;
          price: number | null;
          product_id: string;
          sku: string | null;
          stock: number;
          stock_initialized: boolean;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          barcode?: string | null;
          company_id: string;
          created_at?: string;
          id?: string;
          name: string;
          price?: number | null;
          product_id: string;
          sku?: string | null;
          stock?: number;
          stock_initialized?: boolean;
        };
        Update: {
          active?: boolean;
          barcode?: string | null;
          company_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          price?: number | null;
          product_id?: string;
          sku?: string | null;
          stock?: number;
          stock_initialized?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "product_variants_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_variants_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_variants_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_inventory_valuation";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "product_variants_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_product_availability";
            referencedColumns: ["product_id"];
          },
        ];
      };
      products: {
        Row: {
          active: boolean;
          barcode: string | null;
          brand_id: string | null;
          brand_name: string | null;
          category: string;
          category_id: string | null;
          cbs_cst: string | null;
          cbs_rate: number | null;
          cest: string | null;
          cofins_cst: string | null;
          cofins_rate: number | null;
          committed_stock: number;
          company_id: string | null;
          cost: number;
          created_at: string;
          damaged_stock: number;
          ibs_cst: string | null;
          ibs_rate: number | null;
          icms_rate: number | null;
          id: string;
          ideal_stock: number;
          image_url: string | null;
          ipi_cst: string | null;
          ipi_rate: number | null;
          is_demo: boolean;
          is_favorite: boolean;
          is_weighted: boolean;
          location: string | null;
          min_stock: number;
          name: string;
          online_price: number | null;
          pis_cst: string | null;
          pis_rate: number | null;
          price: number;
          reserved_stock: number;
          sku: string | null;
          stock: number;
          stock_revision: number;
          subcategory: string | null;
          sync_online: boolean;
          tax_accountant_notes: string | null;
          tax_validated_at: string | null;
          tax_validated_by_accountant: boolean;
          taxable_unit: string | null;
          unit: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          barcode?: string | null;
          brand_id?: string | null;
          brand_name?: string | null;
          category?: string;
          category_id?: string | null;
          cbs_cst?: string | null;
          cbs_rate?: number | null;
          cest?: string | null;
          cofins_cst?: string | null;
          cofins_rate?: number | null;
          committed_stock?: number;
          company_id?: string | null;
          cost?: number;
          created_at?: string;
          damaged_stock?: number;
          ibs_cst?: string | null;
          ibs_rate?: number | null;
          icms_rate?: number | null;
          id?: string;
          ideal_stock?: number;
          image_url?: string | null;
          ipi_cst?: string | null;
          ipi_rate?: number | null;
          is_demo?: boolean;
          is_favorite?: boolean;
          is_weighted?: boolean;
          location?: string | null;
          min_stock?: number;
          name: string;
          online_price?: number | null;
          pis_cst?: string | null;
          pis_rate?: number | null;
          price: number;
          reserved_stock?: number;
          sku?: string | null;
          stock?: number;
          stock_revision?: number;
          subcategory?: string | null;
          sync_online?: boolean;
          tax_accountant_notes?: string | null;
          tax_validated_at?: string | null;
          tax_validated_by_accountant?: boolean;
          taxable_unit?: string | null;
          unit?: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          barcode?: string | null;
          brand_id?: string | null;
          brand_name?: string | null;
          category?: string;
          category_id?: string | null;
          cbs_cst?: string | null;
          cbs_rate?: number | null;
          cest?: string | null;
          cofins_cst?: string | null;
          cofins_rate?: number | null;
          committed_stock?: number;
          company_id?: string | null;
          cost?: number;
          created_at?: string;
          damaged_stock?: number;
          ibs_cst?: string | null;
          ibs_rate?: number | null;
          icms_rate?: number | null;
          id?: string;
          ideal_stock?: number;
          image_url?: string | null;
          ipi_cst?: string | null;
          ipi_rate?: number | null;
          is_demo?: boolean;
          is_favorite?: boolean;
          is_weighted?: boolean;
          location?: string | null;
          min_stock?: number;
          name?: string;
          online_price?: number | null;
          pis_cst?: string | null;
          pis_rate?: number | null;
          price?: number;
          reserved_stock?: number;
          sku?: string | null;
          stock?: number;
          stock_revision?: number;
          subcategory?: string | null;
          sync_online?: boolean;
          tax_accountant_notes?: string | null;
          tax_validated_at?: string | null;
          tax_validated_by_accountant?: boolean;
          taxable_unit?: string | null;
          unit?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "products_brand_id_fkey";
            columns: ["brand_id"];
            isOneToOne: false;
            referencedRelation: "product_brands";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "products_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "product_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "products_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_order_items: {
        Row: {
          company_id: string;
          created_at: string;
          id: string;
          product_id: string;
          product_name: string;
          purchase_order_id: string;
          quantity: number;
          received_quantity: number;
          returned_quantity: number;
          unit_cost: number;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          id?: string;
          product_id: string;
          product_name: string;
          purchase_order_id: string;
          quantity?: number;
          received_quantity?: number;
          returned_quantity?: number;
          unit_cost?: number;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          id?: string;
          product_id?: string;
          product_name?: string;
          purchase_order_id?: string;
          quantity?: number;
          received_quantity?: number;
          returned_quantity?: number;
          unit_cost?: number;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_order_items_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_order_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_order_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_inventory_valuation";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "purchase_order_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_product_availability";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "purchase_order_items_purchase_order_id_fkey";
            columns: ["purchase_order_id"];
            isOneToOne: false;
            referencedRelation: "purchase_orders";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_orders: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          company_id: string;
          created_at: string;
          due_date: string | null;
          id: string;
          invoice_key: string | null;
          invoice_number: string | null;
          notes: string | null;
          order_number: number;
          received_amount: number;
          received_at: string | null;
          status: string;
          supplier_id: string | null;
          supplier_name: string;
          total_amount: number;
        };
        ComputedFields: never;
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          company_id: string;
          created_at?: string;
          due_date?: string | null;
          id?: string;
          invoice_key?: string | null;
          invoice_number?: string | null;
          notes?: string | null;
          order_number?: number;
          received_amount?: number;
          received_at?: string | null;
          status?: string;
          supplier_id?: string | null;
          supplier_name: string;
          total_amount?: number;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          company_id?: string;
          created_at?: string;
          due_date?: string | null;
          id?: string;
          invoice_key?: string | null;
          invoice_number?: string | null;
          notes?: string | null;
          order_number?: number;
          received_amount?: number;
          received_at?: string | null;
          status?: string;
          supplier_id?: string | null;
          supplier_name?: string;
          total_amount?: number;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_orders_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_orders_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_receipts: {
        Row: {
          company_id: string;
          created_at: string;
          divergence_notes: string | null;
          due_date: string | null;
          id: string;
          invoice_key: string | null;
          invoice_number: string | null;
          purchase_order_id: string;
          receipt_key: string;
          received_by: string | null;
          total_received: number;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          divergence_notes?: string | null;
          due_date?: string | null;
          id?: string;
          invoice_key?: string | null;
          invoice_number?: string | null;
          purchase_order_id: string;
          receipt_key: string;
          received_by?: string | null;
          total_received?: number;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          divergence_notes?: string | null;
          due_date?: string | null;
          id?: string;
          invoice_key?: string | null;
          invoice_number?: string | null;
          purchase_order_id?: string;
          receipt_key?: string;
          received_by?: string | null;
          total_received?: number;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_receipts_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_receipts_purchase_order_id_fkey";
            columns: ["purchase_order_id"];
            isOneToOne: false;
            referencedRelation: "purchase_orders";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_returns: {
        Row: {
          applied_credit_amount: number;
          company_id: string;
          created_at: string;
          credit_amount: number;
          id: string;
          purchase_order_id: string;
          purchase_order_item_id: string;
          quantity: number;
          reason: string;
          return_key: string;
          returned_by: string | null;
          unapplied_credit_amount: number;
          unit_cost: number;
        };
        ComputedFields: never;
        Insert: {
          applied_credit_amount?: number;
          company_id: string;
          created_at?: string;
          credit_amount?: number;
          id?: string;
          purchase_order_id: string;
          purchase_order_item_id: string;
          quantity: number;
          reason: string;
          return_key: string;
          returned_by?: string | null;
          unapplied_credit_amount?: number;
          unit_cost?: number;
        };
        Update: {
          applied_credit_amount?: number;
          company_id?: string;
          created_at?: string;
          credit_amount?: number;
          id?: string;
          purchase_order_id?: string;
          purchase_order_item_id?: string;
          quantity?: number;
          reason?: string;
          return_key?: string;
          returned_by?: string | null;
          unapplied_credit_amount?: number;
          unit_cost?: number;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_returns_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_returns_purchase_order_id_fkey";
            columns: ["purchase_order_id"];
            isOneToOne: false;
            referencedRelation: "purchase_orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_returns_purchase_order_item_id_fkey";
            columns: ["purchase_order_item_id"];
            isOneToOne: false;
            referencedRelation: "purchase_order_items";
            referencedColumns: ["id"];
          },
        ];
      };
      rate_limits: {
        Row: {
          action: string;
          request_count: number;
          user_id: string;
          window_start: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          request_count?: number;
          user_id: string;
          window_start?: string;
        };
        Update: {
          action?: string;
          request_count?: number;
          user_id?: string;
          window_start?: string;
        };
        Relationships: [];
      };
      receipt_settings: {
        Row: {
          address: string | null;
          auto_print_on_sale: boolean;
          city: string | null;
          cnpj: string | null;
          company_id: string;
          footer_message: string;
          logo_url: string | null;
          next_receipt_number: number;
          paper_width: string;
          phone: string | null;
          pix_key: string | null;
          printer_name: string | null;
          show_barcode: boolean;
          silent_print: boolean;
          store_name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          auto_print_on_sale?: boolean;
          city?: string | null;
          cnpj?: string | null;
          company_id: string;
          footer_message?: string;
          logo_url?: string | null;
          next_receipt_number?: number;
          paper_width?: string;
          phone?: string | null;
          pix_key?: string | null;
          printer_name?: string | null;
          show_barcode?: boolean;
          silent_print?: boolean;
          store_name?: string;
          updated_at?: string;
        };
        Update: {
          address?: string | null;
          auto_print_on_sale?: boolean;
          city?: string | null;
          cnpj?: string | null;
          company_id?: string;
          footer_message?: string;
          logo_url?: string | null;
          next_receipt_number?: number;
          paper_width?: string;
          phone?: string | null;
          pix_key?: string | null;
          printer_name?: string | null;
          show_barcode?: boolean;
          silent_print?: boolean;
          store_name?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "receipt_settings_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: true;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      saas_announcements: {
        Row: {
          active: boolean;
          created_at: string;
          created_by: string | null;
          id: string;
          message: string;
          severity: string;
          target_company_id: string | null;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          message: string;
          severity?: string;
          target_company_id?: string | null;
          title: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          message?: string;
          severity?: string;
          target_company_id?: string | null;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "saas_announcements_target_company_id_fkey";
            columns: ["target_company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      saas_billing_settings: {
        Row: {
          bank_name: string;
          gateway_provider: string;
          id: number;
          pix_key: string;
          pix_key_type: string;
          receiver_city: string;
          receiver_name: string;
          support_whatsapp: string;
          updated_at: string;
          webhook_active: boolean;
        };
        ComputedFields: never;
        Insert: {
          bank_name?: string;
          gateway_provider?: string;
          id?: number;
          pix_key?: string;
          pix_key_type?: string;
          receiver_city?: string;
          receiver_name?: string;
          support_whatsapp?: string;
          updated_at?: string;
          webhook_active?: boolean;
        };
        Update: {
          bank_name?: string;
          gateway_provider?: string;
          id?: number;
          pix_key?: string;
          pix_key_type?: string;
          receiver_city?: string;
          receiver_name?: string;
          support_whatsapp?: string;
          updated_at?: string;
          webhook_active?: boolean;
        };
        Relationships: [];
      };
      saas_changelog: {
        Row: {
          id: string;
          published_at: string;
          release_type: string;
          summary: string;
          title: string;
          version: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          published_at?: string;
          release_type?: string;
          summary: string;
          title: string;
          version: string;
        };
        Update: {
          id?: string;
          published_at?: string;
          release_type?: string;
          summary?: string;
          title?: string;
          version?: string;
        };
        Relationships: [];
      };
      saas_coupons: {
        Row: {
          active: boolean;
          code: string;
          created_at: string;
          description: string;
          discount_percent: number;
          id: string;
          max_uses: number | null;
          used_count: number;
          valid_until: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          code: string;
          created_at?: string;
          description: string;
          discount_percent?: number;
          id?: string;
          max_uses?: number | null;
          used_count?: number;
          valid_until?: string | null;
        };
        Update: {
          active?: boolean;
          code?: string;
          created_at?: string;
          description?: string;
          discount_percent?: number;
          id?: string;
          max_uses?: number | null;
          used_count?: number;
          valid_until?: string | null;
        };
        Relationships: [];
      };
      saas_feature_requests: {
        Row: {
          company_id: string;
          created_at: string;
          description: string;
          id: string;
          status: string;
          title: string;
          votes: number;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          description: string;
          id?: string;
          status?: string;
          title: string;
          votes?: number;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          description?: string;
          id?: string;
          status?: string;
          title?: string;
          votes?: number;
        };
        Relationships: [
          {
            foreignKeyName: "saas_feature_requests_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      saas_invoices: {
        Row: {
          amount: number;
          billing_cycle: string;
          cancelled_at: string | null;
          cancelled_reason: string | null;
          company_id: string;
          coupon_code: string | null;
          created_at: string;
          customer_note: string | null;
          discount_amount: number;
          due_date: string;
          final_amount: number;
          gateway_event_id: string | null;
          id: string;
          kind: string | null;
          paid_at: string | null;
          payment_method: string;
          plan_code: string;
          previous_plan_code: string | null;
          review_justification: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: string;
          superseded_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          billing_cycle?: string;
          cancelled_at?: string | null;
          cancelled_reason?: string | null;
          company_id: string;
          coupon_code?: string | null;
          created_at?: string;
          customer_note?: string | null;
          discount_amount?: number;
          due_date?: string;
          final_amount: number;
          gateway_event_id?: string | null;
          id?: string;
          kind?: string | null;
          paid_at?: string | null;
          payment_method?: string;
          plan_code: string;
          previous_plan_code?: string | null;
          review_justification?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          superseded_by?: string | null;
        };
        Update: {
          amount?: number;
          billing_cycle?: string;
          cancelled_at?: string | null;
          cancelled_reason?: string | null;
          company_id?: string;
          coupon_code?: string | null;
          created_at?: string;
          customer_note?: string | null;
          discount_amount?: number;
          due_date?: string;
          final_amount?: number;
          gateway_event_id?: string | null;
          id?: string;
          kind?: string | null;
          paid_at?: string | null;
          payment_method?: string;
          plan_code?: string;
          previous_plan_code?: string | null;
          review_justification?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          superseded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "saas_invoices_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      saas_plans: {
        Row: {
          active: boolean;
          allowed_modules: NonNullable<Json>;
          badge_label: string | null;
          code: string;
          created_at: string;
          features: NonNullable<Json>;
          fiscal_included: boolean;
          grace_period_days: number;
          id: string;
          ideal_for: string | null;
          integrations_included: boolean;
          max_branches: number;
          max_registers: number;
          max_users: number;
          monthly_price: number;
          name: string;
          price_suffix: string;
          setup_fee: number;
          setup_fee_label: string | null;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          allowed_modules?: NonNullable<Json>;
          badge_label?: string | null;
          code: string;
          created_at?: string;
          features?: NonNullable<Json>;
          fiscal_included?: boolean;
          grace_period_days?: number;
          id?: string;
          ideal_for?: string | null;
          integrations_included?: boolean;
          max_branches?: number;
          max_registers?: number;
          max_users?: number;
          monthly_price?: number;
          name: string;
          price_suffix?: string;
          setup_fee?: number;
          setup_fee_label?: string | null;
          sort_order?: number;
        };
        Update: {
          active?: boolean;
          allowed_modules?: NonNullable<Json>;
          badge_label?: string | null;
          code?: string;
          created_at?: string;
          features?: NonNullable<Json>;
          fiscal_included?: boolean;
          grace_period_days?: number;
          id?: string;
          ideal_for?: string | null;
          integrations_included?: boolean;
          max_branches?: number;
          max_registers?: number;
          max_users?: number;
          monthly_price?: number;
          name?: string;
          price_suffix?: string;
          setup_fee?: number;
          setup_fee_label?: string | null;
          sort_order?: number;
        };
        Relationships: [];
      };
      saas_subscriptions: {
        Row: {
          app_version: string;
          applied_coupon: string | null;
          auto_renew: boolean;
          billing_cycle: string;
          company_id: string;
          contract_address: string | null;
          discount_percent: number;
          expires_at: string | null;
          gateway_customer_id: string | null;
          gateway_subscription_id: string | null;
          grace_until: string | null;
          id: string;
          last_seen_at: string | null;
          notes: string | null;
          owner_document: string | null;
          owner_email: string | null;
          owner_name: string | null;
          owner_phone: string | null;
          plan_code: string;
          scheduled_plan_code: string | null;
          scheduled_plan_effective_at: string | null;
          status: string;
          trial_ends_at: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          app_version?: string;
          applied_coupon?: string | null;
          auto_renew?: boolean;
          billing_cycle?: string;
          company_id: string;
          contract_address?: string | null;
          discount_percent?: number;
          expires_at?: string | null;
          gateway_customer_id?: string | null;
          gateway_subscription_id?: string | null;
          grace_until?: string | null;
          id?: string;
          last_seen_at?: string | null;
          notes?: string | null;
          owner_document?: string | null;
          owner_email?: string | null;
          owner_name?: string | null;
          owner_phone?: string | null;
          plan_code?: string;
          scheduled_plan_code?: string | null;
          scheduled_plan_effective_at?: string | null;
          status?: string;
          trial_ends_at?: string | null;
          updated_at?: string;
        };
        Update: {
          app_version?: string;
          applied_coupon?: string | null;
          auto_renew?: boolean;
          billing_cycle?: string;
          company_id?: string;
          contract_address?: string | null;
          discount_percent?: number;
          expires_at?: string | null;
          gateway_customer_id?: string | null;
          gateway_subscription_id?: string | null;
          grace_until?: string | null;
          id?: string;
          last_seen_at?: string | null;
          notes?: string | null;
          owner_document?: string | null;
          owner_email?: string | null;
          owner_name?: string | null;
          owner_phone?: string | null;
          plan_code?: string;
          scheduled_plan_code?: string | null;
          scheduled_plan_effective_at?: string | null;
          status?: string;
          trial_ends_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fk_saas_subscriptions_plan_code";
            columns: ["plan_code"];
            isOneToOne: false;
            referencedRelation: "saas_plans";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "saas_subscriptions_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: true;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      saas_support_tickets: {
        Row: {
          admin_reply: string | null;
          category: string;
          company_id: string;
          created_at: string;
          description: string;
          id: string;
          priority: string;
          status: string;
          subject: string;
          updated_at: string;
          user_email: string;
        };
        ComputedFields: never;
        Insert: {
          admin_reply?: string | null;
          category?: string;
          company_id: string;
          created_at?: string;
          description: string;
          id?: string;
          priority?: string;
          status?: string;
          subject: string;
          updated_at?: string;
          user_email: string;
        };
        Update: {
          admin_reply?: string | null;
          category?: string;
          company_id?: string;
          created_at?: string;
          description?: string;
          id?: string;
          priority?: string;
          status?: string;
          subject?: string;
          updated_at?: string;
          user_email?: string;
        };
        Relationships: [
          {
            foreignKeyName: "saas_support_tickets_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      saas_system_logs: {
        Row: {
          app_version: string;
          company_id: string | null;
          created_at: string;
          details: string | null;
          id: string;
          log_type: string;
          resolved: boolean;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          app_version?: string;
          company_id?: string | null;
          created_at?: string;
          details?: string | null;
          id?: string;
          log_type?: string;
          resolved?: boolean;
          title: string;
        };
        Update: {
          app_version?: string;
          company_id?: string | null;
          created_at?: string;
          details?: string | null;
          id?: string;
          log_type?: string;
          resolved?: boolean;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "saas_system_logs_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      sale_items: {
        Row: {
          cancelled_quantity: number;
          cost_is_estimated: boolean;
          cost_price: number | null;
          cost_source: string;
          discount_amount: number;
          id: string;
          price: number;
          product_id: string;
          product_name: string;
          product_name_snapshot: string | null;
          quantity: number;
          refunded_qty: number;
          returned_quantity: number;
          sale_id: string;
          tax_snapshot: NonNullable<Json>;
          total: number;
          unit_cost_at_sale: number;
          unit_price: number;
          unit_snapshot: string | null;
          variant_id: string | null;
          variant_name_snapshot: string | null;
        };
        ComputedFields: never;
        Insert: {
          cancelled_quantity?: number;
          cost_is_estimated?: boolean;
          cost_price?: number | null;
          cost_source?: string;
          discount_amount?: number;
          id?: string;
          price?: number;
          product_id: string;
          product_name?: string;
          product_name_snapshot?: string | null;
          quantity: number;
          refunded_qty?: number;
          returned_quantity?: number;
          sale_id: string;
          tax_snapshot?: NonNullable<Json>;
          total?: number;
          unit_cost_at_sale?: number;
          unit_price?: number;
          unit_snapshot?: string | null;
          variant_id?: string | null;
          variant_name_snapshot?: string | null;
        };
        Update: {
          cancelled_quantity?: number;
          cost_is_estimated?: boolean;
          cost_price?: number | null;
          cost_source?: string;
          discount_amount?: number;
          id?: string;
          price?: number;
          product_id?: string;
          product_name?: string;
          product_name_snapshot?: string | null;
          quantity?: number;
          refunded_qty?: number;
          returned_quantity?: number;
          sale_id?: string;
          tax_snapshot?: NonNullable<Json>;
          total?: number;
          unit_cost_at_sale?: number;
          unit_price?: number;
          unit_snapshot?: string | null;
          variant_id?: string | null;
          variant_name_snapshot?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sale_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_inventory_valuation";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "sale_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_product_availability";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "sale_items_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      sale_payments: {
        Row: {
          amount: number;
          amount_received: number | null;
          capture_mode: string;
          card_fee_amount: number;
          card_fee_percent: number;
          change_amount: number;
          company_id: string;
          confirmation_source: string | null;
          confirmed_at: string | null;
          created_at: string;
          id: string;
          installments: number;
          method: string | null;
          net_amount: number;
          payment_method: string | null;
          reconciled: boolean;
          reconciled_at: string | null;
          reference_code: string | null;
          sale_id: string;
          status: string;
          verified_by_provider: boolean;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          amount_received?: number | null;
          capture_mode?: string;
          card_fee_amount?: number;
          card_fee_percent?: number;
          change_amount?: number;
          company_id: string;
          confirmation_source?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
          id?: string;
          installments?: number;
          method?: string | null;
          net_amount?: number;
          payment_method?: string | null;
          reconciled?: boolean;
          reconciled_at?: string | null;
          reference_code?: string | null;
          sale_id: string;
          status?: string;
          verified_by_provider?: boolean;
        };
        Update: {
          amount?: number;
          amount_received?: number | null;
          capture_mode?: string;
          card_fee_amount?: number;
          card_fee_percent?: number;
          change_amount?: number;
          company_id?: string;
          confirmation_source?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
          id?: string;
          installments?: number;
          method?: string | null;
          net_amount?: number;
          payment_method?: string | null;
          reconciled?: boolean;
          reconciled_at?: string | null;
          reference_code?: string | null;
          sale_id?: string;
          status?: string;
          verified_by_provider?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "sale_payments_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_payments_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
        ];
      };
      sale_refund_allocations: {
        Row: {
          amount: number;
          card_receivable_reduction_amount: number;
          cash_movement_id: string | null;
          company_id: string;
          created_at: string;
          financial_entry_id: string | null;
          id: string;
          method: string;
          refund_id: string;
          sale_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          card_receivable_reduction_amount?: number;
          cash_movement_id?: string | null;
          company_id: string;
          created_at?: string;
          financial_entry_id?: string | null;
          id?: string;
          method: string;
          refund_id: string;
          sale_id: string;
          status?: string;
        };
        Update: {
          amount?: number;
          card_receivable_reduction_amount?: number;
          cash_movement_id?: string | null;
          company_id?: string;
          created_at?: string;
          financial_entry_id?: string | null;
          id?: string;
          method?: string;
          refund_id?: string;
          sale_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sale_refund_allocations_cash_movement_fk";
            columns: ["cash_movement_id"];
            isOneToOne: false;
            referencedRelation: "cash_movements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_refund_allocations_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_refund_allocations_financial_entry_id_fkey";
            columns: ["financial_entry_id"];
            isOneToOne: false;
            referencedRelation: "financial_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_refund_allocations_refund_id_fkey";
            columns: ["refund_id"];
            isOneToOne: false;
            referencedRelation: "sale_refunds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_refund_allocations_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
        ];
      };
      sale_refund_items: {
        Row: {
          condition: string | null;
          effective_unit_price: number | null;
          id: string;
          product_id: string;
          quantity: number;
          refund_id: string;
          returned_to_stock: boolean;
          sale_item_id: string;
          subtotal: number;
          unit_price: number;
          variant_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          condition?: string | null;
          effective_unit_price?: number | null;
          id?: string;
          product_id: string;
          quantity: number;
          refund_id: string;
          returned_to_stock?: boolean;
          sale_item_id: string;
          subtotal: number;
          unit_price: number;
          variant_id?: string | null;
        };
        Update: {
          condition?: string | null;
          effective_unit_price?: number | null;
          id?: string;
          product_id?: string;
          quantity?: number;
          refund_id?: string;
          returned_to_stock?: boolean;
          sale_item_id?: string;
          subtotal?: number;
          unit_price?: number;
          variant_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sale_refund_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_refund_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_inventory_valuation";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "sale_refund_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_product_availability";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "sale_refund_items_refund_id_fkey";
            columns: ["refund_id"];
            isOneToOne: false;
            referencedRelation: "sale_refunds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_refund_items_sale_item_id_fkey";
            columns: ["sale_item_id"];
            isOneToOne: false;
            referencedRelation: "sale_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_refund_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      sale_refunds: {
        Row: {
          authorized_by_role: string;
          authorized_mode: string | null;
          cash_movement_id: string | null;
          cash_session_id: string | null;
          cashback_reversed: number;
          company_id: string;
          created_at: string;
          fiscal_status: string | null;
          gross_amount: number | null;
          id: string;
          idempotency_key: string | null;
          loyalty_points_reversed: number;
          operator_id: string;
          receivable_reduction_amount: number;
          refund_method: string | null;
          refund_reason: string;
          refund_status: string;
          refund_type: string;
          refunded_amount: number;
          request_hash: string | null;
          reversal_kind: string | null;
          sale_id: string;
          warnings: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          authorized_by_role?: string;
          authorized_mode?: string | null;
          cash_movement_id?: string | null;
          cash_session_id?: string | null;
          cashback_reversed?: number;
          company_id: string;
          created_at?: string;
          fiscal_status?: string | null;
          gross_amount?: number | null;
          id?: string;
          idempotency_key?: string | null;
          loyalty_points_reversed?: number;
          operator_id?: string;
          receivable_reduction_amount?: number;
          refund_method?: string | null;
          refund_reason: string;
          refund_status?: string;
          refund_type: string;
          refunded_amount: number;
          request_hash?: string | null;
          reversal_kind?: string | null;
          sale_id: string;
          warnings?: NonNullable<Json>;
        };
        Update: {
          authorized_by_role?: string;
          authorized_mode?: string | null;
          cash_movement_id?: string | null;
          cash_session_id?: string | null;
          cashback_reversed?: number;
          company_id?: string;
          created_at?: string;
          fiscal_status?: string | null;
          gross_amount?: number | null;
          id?: string;
          idempotency_key?: string | null;
          loyalty_points_reversed?: number;
          operator_id?: string;
          receivable_reduction_amount?: number;
          refund_method?: string | null;
          refund_reason?: string;
          refund_status?: string;
          refund_type?: string;
          refunded_amount?: number;
          request_hash?: string | null;
          reversal_kind?: string | null;
          sale_id?: string;
          warnings?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "sale_refunds_cash_movement_fk";
            columns: ["cash_movement_id"];
            isOneToOne: false;
            referencedRelation: "cash_movements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_refunds_cash_session_id_fkey";
            columns: ["cash_session_id"];
            isOneToOne: false;
            referencedRelation: "cash_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_refunds_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_refunds_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
        ];
      };
      sale_reversals: {
        Row: {
          actor_user_id: string | null;
          cash_movement_id: string | null;
          cash_session_id: string | null;
          cashback_reversed: number;
          company_id: string;
          created_at: string;
          fiscal_status: string | null;
          gross_amount: number | null;
          id: string;
          loyalty_points_reversed: number;
          reason: string;
          receivable_reduction_amount: number;
          refund_amount: number;
          refund_id: string | null;
          refund_method: string;
          refund_status: string | null;
          restock_condition: string;
          reversal_key: string;
          reversal_type: string;
          sale_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor_user_id?: string | null;
          cash_movement_id?: string | null;
          cash_session_id?: string | null;
          cashback_reversed?: number;
          company_id: string;
          created_at?: string;
          fiscal_status?: string | null;
          gross_amount?: number | null;
          id?: string;
          loyalty_points_reversed?: number;
          reason: string;
          receivable_reduction_amount?: number;
          refund_amount?: number;
          refund_id?: string | null;
          refund_method?: string;
          refund_status?: string | null;
          restock_condition?: string;
          reversal_key: string;
          reversal_type: string;
          sale_id: string;
        };
        Update: {
          actor_user_id?: string | null;
          cash_movement_id?: string | null;
          cash_session_id?: string | null;
          cashback_reversed?: number;
          company_id?: string;
          created_at?: string;
          fiscal_status?: string | null;
          gross_amount?: number | null;
          id?: string;
          loyalty_points_reversed?: number;
          reason?: string;
          receivable_reduction_amount?: number;
          refund_amount?: number;
          refund_id?: string | null;
          refund_method?: string;
          refund_status?: string | null;
          restock_condition?: string;
          reversal_key?: string;
          reversal_type?: string;
          sale_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sale_reversals_cash_movement_fk";
            columns: ["cash_movement_id"];
            isOneToOne: false;
            referencedRelation: "cash_movements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_reversals_cash_session_id_fkey";
            columns: ["cash_session_id"];
            isOneToOne: false;
            referencedRelation: "cash_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_reversals_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_reversals_refund_id_fkey";
            columns: ["refund_id"];
            isOneToOne: false;
            referencedRelation: "sale_refunds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_reversals_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
        ];
      };
      sales: {
        Row: {
          amount_paid: number;
          cash_session_id: string | null;
          change_amount: number;
          client_operation_id: string | null;
          company_id: string | null;
          created_at: string;
          customer_address: string | null;
          customer_id: string | null;
          customer_name: string | null;
          customer_phone: string | null;
          delivery_fee: number;
          discount: number;
          id: string;
          idempotency_key: string | null;
          last_printed_at: string | null;
          number: number;
          offline_auth_jti: string | null;
          offline_created_at: string | null;
          offline_terminal_id: string | null;
          operator_name_snapshot: string | null;
          payment_method: string;
          payment_methods_snapshot: NonNullable<Json>;
          print_count: number;
          receipt_number: number | null;
          remaining_amount: number;
          remaining_balance: number;
          service_fee: number;
          session_id: string | null;
          split_people: number;
          status: string;
          subtotal: number;
          surcharge: number;
          surcharge_amount: number;
          synced_from_offline: boolean;
          terminal_id: string | null;
          total: number;
          total_amount: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_paid?: number;
          cash_session_id?: string | null;
          change_amount?: number;
          client_operation_id?: string | null;
          company_id?: string | null;
          created_at?: string;
          customer_address?: string | null;
          customer_id?: string | null;
          customer_name?: string | null;
          customer_phone?: string | null;
          delivery_fee?: number;
          discount?: number;
          id?: string;
          idempotency_key?: string | null;
          last_printed_at?: string | null;
          number?: number;
          offline_auth_jti?: string | null;
          offline_created_at?: string | null;
          offline_terminal_id?: string | null;
          operator_name_snapshot?: string | null;
          payment_method: string;
          payment_methods_snapshot?: NonNullable<Json>;
          print_count?: number;
          receipt_number?: number | null;
          remaining_amount?: number;
          remaining_balance?: number;
          service_fee?: number;
          session_id?: string | null;
          split_people?: number;
          status?: string;
          subtotal?: number;
          surcharge?: number;
          surcharge_amount?: number;
          synced_from_offline?: boolean;
          terminal_id?: string | null;
          total?: number;
          total_amount?: number;
          user_id?: string;
        };
        Update: {
          amount_paid?: number;
          cash_session_id?: string | null;
          change_amount?: number;
          client_operation_id?: string | null;
          company_id?: string | null;
          created_at?: string;
          customer_address?: string | null;
          customer_id?: string | null;
          customer_name?: string | null;
          customer_phone?: string | null;
          delivery_fee?: number;
          discount?: number;
          id?: string;
          idempotency_key?: string | null;
          last_printed_at?: string | null;
          number?: number;
          offline_auth_jti?: string | null;
          offline_created_at?: string | null;
          offline_terminal_id?: string | null;
          operator_name_snapshot?: string | null;
          payment_method?: string;
          payment_methods_snapshot?: NonNullable<Json>;
          print_count?: number;
          receipt_number?: number | null;
          remaining_amount?: number;
          remaining_balance?: number;
          service_fee?: number;
          session_id?: string | null;
          split_people?: number;
          status?: string;
          subtotal?: number;
          surcharge?: number;
          surcharge_amount?: number;
          synced_from_offline?: boolean;
          terminal_id?: string | null;
          total?: number;
          total_amount?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sales_cash_session_id_fkey";
            columns: ["cash_session_id"];
            isOneToOne: false;
            referencedRelation: "cash_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_offline_auth_jti_fkey";
            columns: ["offline_auth_jti"];
            isOneToOne: false;
            referencedRelation: "offline_authorizations";
            referencedColumns: ["jti"];
          },
          {
            foreignKeyName: "sales_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "cash_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      security_logs: {
        Row: {
          company_id: string | null;
          created_at: string;
          details: string | null;
          event_type: string;
          id: string;
          outcome: string;
          source_origin: string;
          terminal_id: string | null;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id?: string | null;
          created_at?: string;
          details?: string | null;
          event_type: string;
          id?: string;
          outcome?: string;
          source_origin?: string;
          terminal_id?: string | null;
          user_id?: string | null;
        };
        Update: {
          company_id?: string | null;
          created_at?: string;
          details?: string | null;
          event_type?: string;
          id?: string;
          outcome?: string;
          source_origin?: string;
          terminal_id?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      segment_orders: {
        Row: {
          company_id: string;
          created_at: string;
          customer_name: string | null;
          customer_phone: string | null;
          delivery_address: string | null;
          delivery_mode: string;
          id: string;
          items_summary: string;
          notes: string | null;
          order_type: string;
          reference_label: string;
          segment: string;
          size_or_variant: string | null;
          status: string;
          total_amount: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          customer_name?: string | null;
          customer_phone?: string | null;
          delivery_address?: string | null;
          delivery_mode?: string;
          id?: string;
          items_summary: string;
          notes?: string | null;
          order_type?: string;
          reference_label: string;
          segment?: string;
          size_or_variant?: string | null;
          status?: string;
          total_amount?: number;
          updated_at?: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          customer_name?: string | null;
          customer_phone?: string | null;
          delivery_address?: string | null;
          delivery_mode?: string;
          id?: string;
          items_summary?: string;
          notes?: string | null;
          order_type?: string;
          reference_label?: string;
          segment?: string;
          size_or_variant?: string | null;
          status?: string;
          total_amount?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "segment_orders_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_ledger: {
        Row: {
          actor_user_id: string | null;
          available_after: number | null;
          balance_after: number;
          balance_before: number;
          batch_code: string | null;
          company_id: string;
          created_at: string;
          damaged_after: number | null;
          damaged_delta: number;
          divergence_quantity: number;
          expires_at: string | null;
          id: string;
          idempotency_key: string | null;
          movement_type: string;
          product_id: string;
          quantity_delta: number;
          reason: string | null;
          reference_id: string;
          reference_type: string;
          reserved_after: number | null;
          reserved_delta: number;
          unit_cost: number;
        };
        ComputedFields: never;
        Insert: {
          actor_user_id?: string | null;
          available_after?: number | null;
          balance_after: number;
          balance_before: number;
          batch_code?: string | null;
          company_id: string;
          created_at?: string;
          damaged_after?: number | null;
          damaged_delta?: number;
          divergence_quantity?: number;
          expires_at?: string | null;
          id?: string;
          idempotency_key?: string | null;
          movement_type: string;
          product_id: string;
          quantity_delta: number;
          reason?: string | null;
          reference_id: string;
          reference_type: string;
          reserved_after?: number | null;
          reserved_delta?: number;
          unit_cost?: number;
        };
        Update: {
          actor_user_id?: string | null;
          available_after?: number | null;
          balance_after?: number;
          balance_before?: number;
          batch_code?: string | null;
          company_id?: string;
          created_at?: string;
          damaged_after?: number | null;
          damaged_delta?: number;
          divergence_quantity?: number;
          expires_at?: string | null;
          id?: string;
          idempotency_key?: string | null;
          movement_type?: string;
          product_id?: string;
          quantity_delta?: number;
          reason?: string | null;
          reference_id?: string;
          reference_type?: string;
          reserved_after?: number | null;
          reserved_delta?: number;
          unit_cost?: number;
        };
        Relationships: [
          {
            foreignKeyName: "stock_ledger_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_ledger_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_ledger_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_inventory_valuation";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "stock_ledger_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_product_availability";
            referencedColumns: ["product_id"];
          },
        ];
      };
      stock_movements: {
        Row: {
          created_at: string;
          id: string;
          kind: string;
          product_id: string;
          quantity: number;
          reason: string | null;
          sale_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          kind: string;
          product_id: string;
          quantity: number;
          reason?: string | null;
          sale_id?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: string;
          product_id?: string;
          quantity?: number;
          reason?: string | null;
          sale_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "stock_movements_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_inventory_valuation";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_product_availability";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "stock_movements_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_reservations: {
        Row: {
          company_id: string;
          created_at: string;
          expires_at: string;
          external_reference: string;
          id: string;
          order_id: string | null;
          product_id: string;
          quantity: number;
          resolved_at: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          expires_at?: string;
          external_reference: string;
          id?: string;
          order_id?: string | null;
          product_id: string;
          quantity: number;
          resolved_at?: string | null;
          status?: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          expires_at?: string;
          external_reference?: string;
          id?: string;
          order_id?: string | null;
          product_id?: string;
          quantity?: number;
          resolved_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stock_reservations_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_reservations_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_reservations_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_inventory_valuation";
            referencedColumns: ["product_id"];
          },
          {
            foreignKeyName: "stock_reservations_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "vw_product_availability";
            referencedColumns: ["product_id"];
          },
        ];
      };
      superadmin_audit_logs: {
        Row: {
          action: string;
          admin_email: string;
          admin_user_id: string;
          created_at: string;
          id: string;
          justification: string;
          metadata: NonNullable<Json>;
          target_company_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          admin_email: string;
          admin_user_id: string;
          created_at?: string;
          id?: string;
          justification: string;
          metadata?: NonNullable<Json>;
          target_company_id?: string | null;
        };
        Update: {
          action?: string;
          admin_email?: string;
          admin_user_id?: string;
          created_at?: string;
          id?: string;
          justification?: string;
          metadata?: NonNullable<Json>;
          target_company_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "superadmin_audit_logs_target_company_id_fkey";
            columns: ["target_company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      supplier_payables: {
        Row: {
          amount: number;
          bank_account_id: string | null;
          company_id: string;
          competence_date: string | null;
          created_at: string;
          description: string | null;
          document_number: string | null;
          due_date: string | null;
          id: string;
          paid: boolean;
          paid_at: string | null;
          payment_method: string | null;
          purchase_order_id: string | null;
          purchase_receipt_id: string | null;
          settled_amount: number;
          supplier_name: string;
        };
        ComputedFields: never;
        Insert: {
          amount?: number;
          bank_account_id?: string | null;
          company_id: string;
          competence_date?: string | null;
          created_at?: string;
          description?: string | null;
          document_number?: string | null;
          due_date?: string | null;
          id?: string;
          paid?: boolean;
          paid_at?: string | null;
          payment_method?: string | null;
          purchase_order_id?: string | null;
          purchase_receipt_id?: string | null;
          settled_amount?: number;
          supplier_name: string;
        };
        Update: {
          amount?: number;
          bank_account_id?: string | null;
          company_id?: string;
          competence_date?: string | null;
          created_at?: string;
          description?: string | null;
          document_number?: string | null;
          due_date?: string | null;
          id?: string;
          paid?: boolean;
          paid_at?: string | null;
          payment_method?: string | null;
          purchase_order_id?: string | null;
          purchase_receipt_id?: string | null;
          settled_amount?: number;
          supplier_name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "supplier_payables_bank_account_id_fkey";
            columns: ["bank_account_id"];
            isOneToOne: false;
            referencedRelation: "bank_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_payables_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_payables_purchase_order_id_fkey";
            columns: ["purchase_order_id"];
            isOneToOne: false;
            referencedRelation: "purchase_orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_payables_purchase_receipt_id_fkey";
            columns: ["purchase_receipt_id"];
            isOneToOne: false;
            referencedRelation: "purchase_receipts";
            referencedColumns: ["id"];
          },
        ];
      };
      suppliers: {
        Row: {
          active: boolean;
          category: string | null;
          cnpj: string | null;
          company_id: string;
          contact_name: string | null;
          created_at: string;
          email: string | null;
          id: string;
          name: string;
          notes: string | null;
          payment_terms: string | null;
          phone: string | null;
          trade_name: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          category?: string | null;
          cnpj?: string | null;
          company_id: string;
          contact_name?: string | null;
          created_at?: string;
          email?: string | null;
          id?: string;
          name: string;
          notes?: string | null;
          payment_terms?: string | null;
          phone?: string | null;
          trade_name?: string | null;
        };
        Update: {
          active?: boolean;
          category?: string | null;
          cnpj?: string | null;
          company_id?: string;
          contact_name?: string | null;
          created_at?: string;
          email?: string | null;
          id?: string;
          name?: string;
          notes?: string | null;
          payment_terms?: string | null;
          phone?: string | null;
          trade_name?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "suppliers_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      support_access_sessions: {
        Row: {
          company_id: string;
          created_at: string;
          expires_at: string;
          id: string;
          permissions: string[];
          reason: string;
          revoked_at: string | null;
          staff_email: string;
          staff_role: string;
          staff_user_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          expires_at: string;
          id?: string;
          permissions?: string[];
          reason: string;
          revoked_at?: string | null;
          staff_email: string;
          staff_role: string;
          staff_user_id: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          expires_at?: string;
          id?: string;
          permissions?: string[];
          reason?: string;
          revoked_at?: string | null;
          staff_email?: string;
          staff_role?: string;
          staff_user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_access_sessions_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      user_company_memberships: {
        Row: {
          company_id: string;
          created_at: string;
          id: string;
          is_default: boolean;
          role: string;
          role_id: string | null;
          status: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          id?: string;
          is_default?: boolean;
          role?: string;
          role_id?: string | null;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          id?: string;
          is_default?: boolean;
          role?: string;
          role_id?: string | null;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_company_memberships_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_company_memberships_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "company_roles";
            referencedColumns: ["id"];
          },
        ];
      };
      user_profiles: {
        Row: {
          company_id: string | null;
          created_at: string;
          email: string | null;
          full_name: string | null;
          id: string;
          is_superadmin: boolean;
          role: string;
          role_id: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          company_id?: string | null;
          created_at?: string;
          email?: string | null;
          full_name?: string | null;
          id: string;
          is_superadmin?: boolean;
          role?: string;
          role_id?: string | null;
          status?: string;
        };
        Update: {
          company_id?: string | null;
          created_at?: string;
          email?: string | null;
          full_name?: string | null;
          id?: string;
          is_superadmin?: boolean;
          role?: string;
          role_id?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_profiles_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_profiles_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "company_roles";
            referencedColumns: ["id"];
          },
        ];
      };
      webhook_deliveries: {
        Row: {
          attempt_number: number | null;
          company_id: string;
          created_at: string;
          endpoint_id: string | null;
          error_code: string | null;
          event_type: string;
          id: string;
          idempotency_key: string | null;
          outbox_delivery_id: string | null;
          outbox_event_id: string | null;
          payload: NonNullable<Json>;
          response_body: string | null;
          response_snippet: string | null;
          response_status: number | null;
          success: boolean;
        };
        ComputedFields: never;
        Insert: {
          attempt_number?: number | null;
          company_id: string;
          created_at?: string;
          endpoint_id?: string | null;
          error_code?: string | null;
          event_type: string;
          id?: string;
          idempotency_key?: string | null;
          outbox_delivery_id?: string | null;
          outbox_event_id?: string | null;
          payload?: NonNullable<Json>;
          response_body?: string | null;
          response_snippet?: string | null;
          response_status?: number | null;
          success?: boolean;
        };
        Update: {
          attempt_number?: number | null;
          company_id?: string;
          created_at?: string;
          endpoint_id?: string | null;
          error_code?: string | null;
          event_type?: string;
          id?: string;
          idempotency_key?: string | null;
          outbox_delivery_id?: string | null;
          outbox_event_id?: string | null;
          payload?: NonNullable<Json>;
          response_body?: string | null;
          response_snippet?: string | null;
          response_status?: number | null;
          success?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "webhook_deliveries_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "webhook_deliveries_endpoint_id_fkey";
            columns: ["endpoint_id"];
            isOneToOne: false;
            referencedRelation: "webhook_endpoints";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "webhook_deliveries_outbox_delivery_id_fkey";
            columns: ["outbox_delivery_id"];
            isOneToOne: false;
            referencedRelation: "integration_outbox_deliveries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "webhook_deliveries_outbox_event_id_fkey";
            columns: ["outbox_event_id"];
            isOneToOne: false;
            referencedRelation: "integration_outbox_events";
            referencedColumns: ["id"];
          },
        ];
      };
      webhook_endpoints: {
        Row: {
          active: boolean;
          allowed_scopes: string[];
          api_key_id: string | null;
          company_id: string;
          created_at: string;
          events: string[];
          failure_count: number;
          id: string;
          last_triggered_at: string | null;
          max_payload_bytes: number;
          name: string;
          secret: string;
          timeout_ms: number;
          updated_at: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          allowed_scopes?: string[];
          api_key_id?: string | null;
          company_id: string;
          created_at?: string;
          events?: string[];
          failure_count?: number;
          id?: string;
          last_triggered_at?: string | null;
          max_payload_bytes?: number;
          name: string;
          secret: string;
          timeout_ms?: number;
          updated_at?: string;
          url: string;
        };
        Update: {
          active?: boolean;
          allowed_scopes?: string[];
          api_key_id?: string | null;
          company_id?: string;
          created_at?: string;
          events?: string[];
          failure_count?: number;
          id?: string;
          last_triggered_at?: string | null;
          max_payload_bytes?: number;
          name?: string;
          secret?: string;
          timeout_ms?: number;
          updated_at?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "webhook_endpoints_api_key_id_fkey";
            columns: ["api_key_id"];
            isOneToOne: false;
            referencedRelation: "api_keys";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "webhook_endpoints_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      vw_commercial_sale_facts: {
        Row: {
          channel: string | null;
          cmv_estimated_amount: number | null;
          cmv_known_cost: number | null;
          company_id: string | null;
          competence_date: string | null;
          counts_in_sales_count: boolean | null;
          customer_name: string | null;
          customer_phone: string | null;
          discount_amount: number | null;
          gross_amount: number | null;
          has_estimated_cost: boolean | null;
          is_cancelled: boolean | null;
          net_amount: number | null;
          occurred_at: string | null;
          operator_id: string | null;
          order_id: string | null;
          primary_payment_method: string | null;
          reference_number: string | null;
          refunds_amount: number | null;
          sale_id: string | null;
          status: string | null;
          total_amount: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      vw_inventory_valuation: {
        Row: {
          active: boolean | null;
          available_stock: number | null;
          available_value_cost: number | null;
          available_value_price: number | null;
          category: string | null;
          company_id: string | null;
          cost: number | null;
          damaged_stock: number | null;
          in_transit_stock: number | null;
          min_stock: number | null;
          name: string | null;
          physical_stock: number | null;
          price: number | null;
          product_id: string | null;
          reserved_stock: number | null;
          sku: string | null;
          stock_value_cost: number | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "products_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      vw_managerial_dre_summary: {
        Row: {
          cancelled_sales_amount: number | null;
          card_fees: number | null;
          cmv_cost: number | null;
          company_id: string | null;
          competence_month: string | null;
          completed_sales_count: number | null;
          fixed_expenses: number | null;
          gross_profit: number | null;
          gross_revenue: number | null;
          net_revenue: number | null;
          online_gross_revenue: number | null;
          online_orders_count: number | null;
          other_income: number | null;
          refunds_deduction: number | null;
          sales_discounts: number | null;
          taxes: number | null;
          variable_expenses: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      vw_product_availability: {
        Row: {
          active: boolean | null;
          available_stock: number | null;
          barcode: string | null;
          category: string | null;
          company_id: string | null;
          cost: number | null;
          damaged_stock: number | null;
          in_transit_stock: number | null;
          min_stock: number | null;
          name: string | null;
          online_price: number | null;
          physical_stock: number | null;
          price: number | null;
          product_id: string | null;
          reserved_stock: number | null;
          sku: string | null;
          stock_revision: number | null;
          sync_online: boolean | null;
          unit: string | null;
          updated_at: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "products_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      adjust_stock: {
        Args: { _kind: string; _product: string; _qty: number; _reason: string };
        Returns: undefined;
      };
      adjust_stock_external_tx: {
        Args: {
          p_company_id: string;
          p_expected_revision: number;
          p_idempotency_key?: string;
          p_integration_provider: string;
          p_product_id: string;
          p_reason: string;
          p_sku: string;
          p_target_stock: number;
        };
        Returns: Json;
      };
      allocate_next_receipt_number: {
        Args: { _sale_id?: string };
        Returns: number;
      };
      add_customer_credit_tx: {
        Args: { _amount: number; _customer_key: string; _customer_name: string };
        Returns: Json;
      };
      add_customer_ledger_entry_tx: {
        Args: {
          _amount?: number;
          _customer_id: string;
          _description?: string;
          _due_date?: string;
          _kind: string;
          _points?: number;
        };
        Returns: Json;
      };
      confirm_purchase_receipt_payable: {
        Args: { p_receipt_id: string };
        Returns: Json;
      };
      create_gift_card_tx: {
        Args: { _code: string; _customer_name?: string; _initial_balance: number };
        Returns: Json;
      };
      list_integration_connections_tx: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      save_integration_connection_tx: {
        Args: {
          _active: boolean;
          _category: string;
          _config: Json;
          _display_name: string;
          _provider: string;
        };
        Returns: Json;
      };
      apply_bank_account_movement: {
        Args: {
          _amount: number;
          _bank_account_id: string;
          _company_id: string;
          _description: string;
          _idempotency_key: string;
          _kind: string;
          _payment_method: string;
          _reference_id: string;
          _reference_type: string;
        };
        Returns: string;
      };
      apply_fiscal_provider_result_tx: {
        Args: {
          p_access_key?: string;
          p_company_id: string;
          p_document_id: string;
          p_new_status: string;
          p_protocol_number?: string;
          p_provider_doc_id?: string;
          p_raw_response?: Json;
          p_sefaz_code?: string;
          p_sefaz_message?: string;
          p_xml_content?: string;
        };
        Returns: Json;
      };
      apply_settlement_cash_effect: {
        Args: {
          _bank_account_id: string;
          _company_id: string;
          _description: string;
          _idempotency_key: string;
          _payment_method: string;
          _reference_id: string;
          _reference_type: string;
          _signed_amount: number;
        };
        Returns: Json;
      };
      apply_stock_movement_tx: {
        Args: {
          p_actor_user_id?: string;
          p_allow_negative?: boolean;
          p_company_id: string;
          p_damaged_delta?: number;
          p_idempotency_key?: string;
          p_movement_type: string;
          p_product_id: string;
          p_quantity_delta: number;
          p_reason?: string;
          p_reference_id?: string;
          p_reference_type?: string;
          p_reserved_delta?: number;
          p_unit_cost?: number;
          p_update_avg_cost?: boolean;
        };
        Returns: Json;
      };
      approve_fiscal_production_tx: {
        Args: { p_company_id: string; p_evidence: string };
        Returns: Json;
      };
      approve_purchase_order_tx: {
        Args: { p_purchase_order_id: string };
        Returns: Json;
      };
      assert_fiscal_config_permission: {
        Args: { p_company_id: string };
        Returns: string;
      };
      assert_omnichannel_actor: {
        Args: { p_company_id: string };
        Returns: string;
      };
      assert_same_tenant_fk: {
        Args: {
          _expected_company_id: string;
          _fk_id: string;
          _label: string;
          _table: unknown;
        };
        Returns: undefined;
      };
      assert_server_only_context: {
        Args: { p_operation: string };
        Returns: undefined;
      };
      audit_tenant_duplicates: {
        Args: Record<PropertyKey, never>;
        Returns: {
          category: string;
          company_id: string;
          conflict_key: string;
          duplicate_count: number;
          record_ids: string[];
        }[];
      };
      auth_company_id: { Args: Record<PropertyKey, never>; Returns: string };
      can_access_support_company: {
        Args: { target_company_id: string };
        Returns: boolean;
      };
      cancel_purchase_order_tx: {
        Args: { p_purchase_order_id: string; p_reason: string };
        Returns: Json;
      };
      cancel_sale: {
        Args: { _reason?: string; _sale_id: string };
        Returns: undefined;
      };
      cash_close_mode: { Args: Record<PropertyKey, never>; Returns: string };
      cash_session_summary_data: {
        Args: { _session_id: string };
        Returns: Json;
      };
      check_rate_limit: {
        Args: {
          _action: string;
          _max_requests: number;
          _window_seconds: number;
        };
        Returns: undefined;
      };
      checkout_sale_v2: {
        Args: {
          _allow_partial?: boolean;
          _cash_session_id?: string;
          _client_operation_id?: string;
          _customer_address?: string;
          _customer_id?: string;
          _customer_name?: string;
          _customer_phone?: string;
          _delivery_fee?: number;
          _discount?: number;
          _idempotency_key?: string;
          _items: Json;
          _offline_auth_jti?: string;
          _offline_created_at?: string;
          _offline_terminal_id?: string;
          _payments: Json;
          _receivable_due_days?: number;
          _service_fee?: number;
          _split_people?: number;
          _surcharge?: number;
          _terminal_id?: string;
        };
        Returns: {
          amount_applied: number;
          change_amount: number;
          idempotent_replay: boolean;
          number: number;
          receipt_number: number;
          remaining_amount: number;
          sale_id: string;
          total: number;
        }[];
      };
      claim_outbox_deliveries: {
        Args: {
          p_company_id?: string;
          p_lease_seconds?: number;
          p_limit?: number;
          p_worker_id: string;
        };
        Returns: {
          aggregate_id: string;
          aggregate_type: string;
          attempt_number: number;
          company_id: string;
          delivery_id: string;
          endpoint_allowed_scopes: string[];
          endpoint_events: string[];
          endpoint_id: string;
          endpoint_max_payload_bytes: number;
          endpoint_secret: string;
          endpoint_timeout_ms: number;
          endpoint_url: string;
          event_created_at: string;
          event_sequence: number;
          event_type: string;
          outbox_event_id: string;
          payload: Json;
        }[];
      };
      close_cash_session_tx: {
        Args: {
          _counted_amount: number;
          _justification?: string;
          _session_id: string;
        };
        Returns: Json;
      };
      commercial_indicators_json: {
        Args: { _can_cost: boolean; _comp: string; _from: string; _to: string };
        Returns: Json;
      };
      company_purge_delete_authorized: {
        Args: { p_company_id: string };
        Returns: boolean;
      };
      compensate_omnichannel_cancellation: {
        Args: {
          p_actor: string;
          p_order: Omit<
            Database["public"]["Tables"]["omnichannel_orders"]["Row"],
            Database["public"]["Tables"]["omnichannel_orders"]["ComputedFields"]
          >;
          p_refund_amount: number;
          p_refund_document: string;
          p_target_status: string;
        };
        Returns: {
          channel: string;
          company_id: string;
          created_at: string;
          customer_document: string | null;
          customer_email: string | null;
          customer_name: string;
          customer_phone: string | null;
          delivery_address: NonNullable<Json>;
          delivery_status: string;
          discount_amount: number;
          external_order_id: string;
          id: string;
          integration_provider: string;
          metadata: NonNullable<Json>;
          notes: string | null;
          order_number: number;
          order_status: string;
          paid_amount: number;
          payment_confirmation_source: string | null;
          payment_confirmed_at: string | null;
          payment_evidence: Json | null;
          payment_method: string;
          payment_status: string;
          refund_pending_amount: number;
          refunded_amount: number;
          request_hash: string | null;
          shipping_amount: number;
          stock_status: string;
          subtotal: number;
          total_amount: number;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "omnichannel_orders";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      complete_outbox_delivery: {
        Args: {
          p_delivery_id: string;
          p_error_code?: string;
          p_payload?: Json;
          p_response_snippet?: string;
          p_response_status?: number;
          p_success: boolean;
          p_worker_id: string;
        };
        Returns: Json;
      };
      configure_fiscal_provider_tx: {
        Args: {
          p_company_id: string;
          p_display_name?: string;
          p_environment: string;
          p_provider_code: string;
          p_provider_company_ref?: string;
        };
        Returns: Json;
      };
      confirm_omnichannel_payment_tx: {
        Args: {
          p_actor?: string;
          p_company_id: string;
          p_evidence: Json;
          p_idempotency_key?: string;
          p_order_id: string;
          p_request_hash?: string;
        };
        Returns: Json;
      };
      consume_api_rate_limit_tx: {
        Args: { p_api_key_id: string; p_limit_per_min: number };
        Returns: Json;
      };
      create_bank_account_tx: {
        Args: { _bank_name?: string; _initial_balance?: number; _name: string };
        Returns: Json;
      };
      create_financial_entry_tx: {
        Args: {
          _amount: number;
          _bank_account_id?: string;
          _category: string;
          _competence_date?: string;
          _cost_center_id?: string;
          _description: string;
          _document_number?: string;
          _due_date: string;
          _expense_type: string;
          _idempotency_key?: string;
          _kind: string;
          _notes?: string;
          _paid?: boolean;
          _party_name?: string;
          _payment_method?: string;
        };
        Returns: Json;
      };
      create_omnichannel_order_tx: {
        Args: {
          p_channel: string;
          p_company_id: string;
          p_customer: Json;
          p_discount?: number;
          p_external_order_id: string;
          p_idempotency_key?: string;
          p_items: Json;
          p_metadata?: Json;
          p_notes?: string;
          p_payment_evidence?: Json;
          p_payment_method?: string;
          p_payment_status?: string;
          p_provider: string;
          p_request_hash?: string;
          p_reserve_minutes?: number;
          p_shipping?: number;
        };
        Returns: Json;
      };
      create_payment_refund_tx: {
        Args: {
          p_amount: number;
          p_authorized_by?: string;
          p_company_id: string;
          p_idempotency_key: string;
          p_reason: string;
          p_transaction_id: string;
        };
        Returns: Json;
      };
      create_product_variant_tx: {
        Args: {
          _barcode?: string;
          _name: string;
          _opening_stock?: number;
          _price?: number;
          _product_id: string;
          _sku?: string;
        };
        Returns: string;
      };
      create_products_with_opening_stock_tx: {
        Args: { p_products: Json };
        Returns: Json;
      };
      create_purchase_order_tx: {
        Args: {
          p_due_date?: string;
          p_invoice_key?: string;
          p_invoice_number?: string;
          p_items: Json;
          p_notes?: string;
          p_supplier_id?: string;
          p_supplier_name: string;
        };
        Returns: Json;
      };
      create_sale_remaining_title_tx: {
        Args: { _sale_id: string };
        Returns: Json;
      };
      create_webhook_endpoint: {
        Args: { p_events?: string[]; p_name: string; p_url: string };
        Returns: Json;
      };
      current_company_id: { Args: Record<PropertyKey, never>; Returns: string };
      enqueue_outbox_test_event: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      export_customer_personal_data: {
        Args: {
          p_customer_id: string;
          p_reason: string;
          p_source_origin?: string;
          p_terminal_id?: string;
        };
        Returns: Json;
      };
      financial_actor_company: {
        Args: { _permissions: string[] };
        Returns: string;
      };
      fiscal_document_transition_allowed: {
        Args: { p_from: string; p_to: string };
        Returns: boolean;
      };
      generate_payment_reconciliation: {
        Args: {
          p_channel?: string;
          p_company_id: string;
          p_period_end: string;
          p_period_start: string;
        };
        Returns: Json;
      };
      get_cash_flow_realized: {
        Args: { _from: string; _to: string };
        Returns: Json;
      };
      get_cash_session_summary: { Args: { _session_id: string }; Returns: Json };
      get_commercial_indicators: {
        Args: { _from: string; _to: string };
        Returns: Json;
      };
      get_company_cash_registers: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      get_company_license_state: {
        Args: { _company_id: string };
        Returns: Json;
      };
      cancel_my_pending_invoice: {
        Args: { _invoice_id: string; _reason?: string };
        Returns: Json;
      };
      reconcile_my_billing: {
        Args: { _company_id: string };
        Returns: undefined;
      };
      request_plan_invoice: {
        Args: {
          _company_id: string;
          _plan_code: string;
          _billing_cycle: string;
          _payment_method?: string;
          _coupon_code?: string;
          _customer_note?: string;
        };
        Returns: Json;
      };
      set_invoice_customer_note: {
        Args: { _invoice_id: string; _note: string };
        Returns: Json;
      };
      set_subscription_auto_renew: {
        Args: { _company_id: string; _auto_renew: boolean };
        Returns: undefined;
      };
      superadmin_list_pending_invoices: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      superadmin_list_registration_queue: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      superadmin_review_registration: {
        Args: {
          _company_id: string;
          _decision: string;
          _justification: string;
          _payment_checked?: boolean;
        };
        Returns: Json;
      };
      get_my_registration_payment: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      submit_registration_payment_proof: {
        Args: {
          _invoice_id: string;
          _proof_path: string;
          _file_name: string;
          _note?: string;
        };
        Returns: Json;
      };
      superadmin_ensure_demo_company: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      superadmin_reset_demo_data: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      superadmin_view_company_snapshot: {
        Args: { _company_id: string; _justification: string };
        Returns: Json;
      };
      superadmin_review_invoice: {
        Args: {
          _invoice_id: string;
          _decision: string;
          _justification: string;
          _observation?: string;
        };
        Returns: Json;
      };
      validate_saas_coupon: {
        Args: { _company_id: string; _code: string };
        Returns: Json;
      };
      get_company_payment_fees: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      get_dashboard_indicators: { Args: { _period: string }; Returns: Json };
      get_dre_report: { Args: { _month: string }; Returns: Json };
      get_fiscal_config_tx: { Args: { p_company_id: string }; Returns: Json };
      get_my_company_id: { Args: Record<PropertyKey, never>; Returns: string };
      get_my_permissions: { Args: Record<PropertyKey, never>; Returns: Json };
      get_platform_role: { Args: Record<PropertyKey, never>; Returns: string };
      get_top_selling_products: {
        Args: { _limit?: number };
        Returns: {
          product_id: string;
          total_qty: number;
        }[];
      };
      has_company_module: { Args: { p_module: string }; Returns: boolean };
      has_manager_pin: { Args: Record<PropertyKey, never>; Returns: boolean };
      has_company_permission: { Args: { p_perm: string }; Returns: boolean };
      invite_company_member: {
        Args: { _email: string; _full_name: string; _role_id: string };
        Returns: string;
      };
      is_company_operational: {
        Args: { _company_id: string };
        Returns: boolean;
      };
      is_nexa_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_nexa_staff: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_nexapdv_superadmin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      is_own_company_cash_session: {
        Args: { _session_id: string };
        Returns: boolean;
      };
      is_own_company_product: {
        Args: { _product_id: string };
        Returns: boolean;
      };
      is_own_company_refund: { Args: { _refund_id: string }; Returns: boolean };
      is_own_company_sale: { Args: { _sale_id: string }; Returns: boolean };
      is_superadmin: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_trusted_mutation: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      list_company_roles: { Args: Record<PropertyKey, never>; Returns: Json };
      list_company_team: { Args: Record<PropertyKey, never>; Returns: Json };
      list_pending_reconciliations: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      mask_pii_value: { Args: { _kind: string; _val: string }; Returns: string };
      materialize_outbox_deliveries: {
        Args: { p_limit?: number };
        Returns: Json;
      };
      materialize_outbox_deliveries_impl: {
        Args: { p_company_id?: string; p_event_id?: string; p_limit?: number };
        Returns: Json;
      };
      omnichannel_dimensions: {
        Args: {
          p_order: Omit<
            Database["public"]["Tables"]["omnichannel_orders"]["Row"],
            Database["public"]["Tables"]["omnichannel_orders"]["ComputedFields"]
          >;
        };
        Returns: Json;
      };
      omnichannel_order_response: {
        Args: {
          p_order: Omit<
            Database["public"]["Tables"]["omnichannel_orders"]["Row"],
            Database["public"]["Tables"]["omnichannel_orders"]["ComputedFields"]
          >;
        };
        Returns: Json;
      };
      open_cash_session_tx: {
        Args: {
          _blind_closing?: boolean;
          _opening_amount?: number;
          _register_id?: string;
          _shift_label?: string;
          _terminal_name?: string;
        };
        Returns: Json;
      };
      outbox_backoff_seconds: { Args: { p_attempts: number }; Returns: number };
      outbox_endpoint_subscribes: {
        Args: {
          p_allowed_scopes: string[];
          p_event_type: string;
          p_events: string[];
        };
        Returns: boolean;
      };
      outbox_is_permanent_failure: {
        Args: { p_error_code: string; p_response_status: number };
        Returns: boolean;
      };
      outbox_queue_health: { Args: { p_company_id?: string }; Returns: Json };
      outbox_recent_events: { Args: { p_limit?: number }; Returns: Json };
      payment_status_rank: { Args: { p_status: string }; Returns: number };
      prepare_fiscal_document_tx: {
        Args: {
          p_actor_user_id: string;
          p_company_id: string;
          p_customer_document?: string;
          p_customer_name?: string;
          p_doc_model: string;
          p_idempotency_key: string;
          p_sale_id?: string;
          p_total_amount?: number;
        };
        Returns: Json;
      };
      process_customer_lgpd_erasure: {
        Args: {
          p_customer_id: string;
          p_reason: string;
          p_source_origin?: string;
          p_terminal_id?: string;
        };
        Returns: Json;
      };
      process_sale_refund: {
        Args: {
          _idempotency_key?: string;
          _items?: Json;
          _manager_pin: string;
          _reason: string;
          _return_to_stock?: boolean;
          _sale_id: string;
        };
        Returns: Json;
      };
      process_verified_pix_webhook_tx: {
        Args: {
          p_currency?: string;
          p_expected_company_id?: string;
          p_new_status?: string;
          p_paid_amount: number;
          p_payer_document?: string;
          p_payer_name?: string;
          p_provider_code: string;
          p_provider_event_id: string;
          p_provider_verified?: boolean;
          p_raw_payload?: Json;
          p_txid: string;
        };
        Returns: Json;
      };
      provision_default_company_roles: {
        Args: { p_company_id: string };
        Returns: undefined;
      };
      purchasing_actor_company_id: {
        Args: { p_permissions: string[] };
        Returns: string;
      };
      purge_company_tx: {
        Args: { p_company_id: string; p_reason: string };
        Returns: Json;
      };
      receive_purchase_order_tx: {
        Args: {
          p_divergence_justification?: string;
          p_due_date?: string;
          p_invoice_key?: string;
          p_invoice_number?: string;
          p_items: Json;
          p_purchase_order_id: string;
          p_receipt_key: string;
        };
        Returns: Json;
      };
      recompute_outbox_event_status: {
        Args: { p_event_id: string };
        Returns: string;
      };
      record_audit_event: {
        Args: {
          p_action: string;
          p_details?: string;
          p_entity_id?: string;
          p_entity_type: string;
          p_new_data?: Json;
          p_old_data?: Json;
          p_outcome?: string;
          p_reason?: string;
          p_source_origin?: string;
          p_terminal_id?: string;
        };
        Returns: string;
      };
      record_offline_stock_divergence: {
        Args: {
          p_central_stock: number;
          p_client_operation_id: string;
          p_company_id: string;
          p_expected_local_stock: number;
          p_product_id: string;
          p_product_name: string;
          p_sale_id: string;
          p_sold_qty: number;
          p_terminal_id: string;
        };
        Returns: string;
      };
      record_omnichannel_event: {
        Args: {
          p_actor: string;
          p_event_type: string;
          p_order: Omit<
            Database["public"]["Tables"]["omnichannel_orders"]["Row"],
            Database["public"]["Tables"]["omnichannel_orders"]["ComputedFields"]
          >;
          p_previous_dimensions: Json;
          p_reason: string;
        };
        Returns: undefined;
      };
      record_sale_payments_tx: {
        Args: {
          p_channel?: string;
          p_company_id: string;
          p_payments: Json;
          p_sale_id: string;
          p_sale_total: number;
        };
        Returns: Json;
      };
      recover_customer_snapshot: {
        Args: {
          p_reason: string;
          p_snapshot_id: string;
          p_source_origin?: string;
          p_terminal_id?: string;
        };
        Returns: Json;
      };
      redact_sensitive_text: { Args: { p_input: string }; Returns: string };
      register_cash_movement_tx: {
        Args: {
          _amount: number;
          _bank_account_id?: string;
          _kind: string;
          _reason?: string;
          _session_id: string;
        };
        Returns: Json;
      };
      register_purchase_return_tx: {
        Args: {
          p_purchase_order_id: string;
          p_purchase_order_item_id: string;
          p_quantity: number;
          p_reason: string;
          p_return_key: string;
        };
        Returns: Json;
      };
      register_receipt_print: { Args: { _sale_id: string }; Returns: number };
      release_expired_stock_reservations: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      reprocess_outbox_event: { Args: { p_event_id: string }; Returns: Json };
      request_support_access_session: {
        Args: {
          _company_id: string;
          _duration_minutes?: number;
          _permissions?: string[];
          _reason: string;
        };
        Returns: Json;
      };
      reverse_sale_tx: {
        Args: {
          _cash_session_id?: string;
          _idempotency_key?: string;
          _items?: Json;
          _kind: string;
          _manager_pin?: string;
          _reason: string;
          _refund_allocations?: Json;
          _refund_amount?: number;
          _refund_method?: string;
          _sale_id: string;
        };
        Returns: Json;
      };
      review_cash_session: {
        Args: { _notes?: string; _session_id: string };
        Returns: undefined;
      };
      revoke_member_sessions: {
        Args: { _member_id: string };
        Returns: undefined;
      };
      revoke_support_access_session: {
        Args: { _session_id: string };
        Returns: undefined;
      };
      rotate_api_key_tx: {
        Args: {
          p_company_id: string;
          p_expires_at?: string;
          p_new_key_hash: string;
          p_new_key_prefix: string;
          p_old_key_id: string;
        };
        Returns: Json;
      };
      run_commercial_integrity_audit: {
        Args: { p_company_id: string };
        Returns: Json;
      };
      sale_reversal_authorization_mode: {
        Args: { _kind: string };
        Returns: string;
      };
      sale_reversal_result: {
        Args: { _refund_id: string; _replay: boolean };
        Returns: Json;
      };
      sanitize_audit_jsonb: { Args: { p_data: Json }; Returns: Json };
      save_fiscal_settings_tx: {
        Args: {
          p_clear_csc?: boolean;
          p_company_id: string;
          p_nfce_csc_id?: string;
          p_nfce_csc_token?: string;
          p_settings: Json;
        };
        Returns: Json;
      };
      schedule_outbox_processor: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      seed_default_company_roles: {
        Args: { _comp_id: string };
        Returns: undefined;
      };
      set_financial_entry_reconciled_tx: {
        Args: { _entry_id: string; _reconciled: boolean };
        Returns: Json;
      };
      set_fiscal_emission_enabled_tx: {
        Args: { p_company_id: string; p_enabled: boolean };
        Returns: Json;
      };
      set_manager_pin: { Args: { _new_pin: string }; Returns: undefined };
      settle_card_receivable_tx: {
        Args: {
          _bank_account_id?: string;
          _idempotency_key?: string;
          _receivable_id: string;
        };
        Returns: Json;
      };
      settle_financial_entry_tx: {
        Args: {
          _amount?: number;
          _bank_account_id?: string;
          _entry_id: string;
          _evidence_reference?: string;
          _idempotency_key?: string;
          _payment_method?: string;
        };
        Returns: Json;
      };
      settle_omnichannel_receipt_entry: {
        Args: { _entry_id: string };
        Returns: boolean;
      };
      settle_pending_provider_refund_tx: {
        Args: {
          _allocation_id: string;
          _bank_account_id?: string;
          _evidence_reference: string;
        };
        Returns: Json;
      };
      settle_supplier_payable_tx: {
        Args: {
          _amount?: number;
          _bank_account_id?: string;
          _idempotency_key?: string;
          _payable_id: string;
          _payment_method?: string;
        };
        Returns: Json;
      };
      show_limit: { Args: Record<PropertyKey, never>; Returns: number };
      show_trgm: { Args: { "": string }; Returns: string[] };
      superadmin_create_announcement: {
        Args: {
          _justification: string;
          _message: string;
          _severity: string;
          _target_company_id: string;
          _title: string;
        };
        Returns: undefined;
      };
      superadmin_get_overview: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      superadmin_inspect_company: {
        Args: { _company_id: string; _justification: string };
        Returns: Json;
      };
      superadmin_list_companies: {
        Args: Record<PropertyKey, never>;
        Returns: {
          business_segment: string;
          company_id: string;
          company_name: string;
          created_at: string;
          enabled_modules: Json;
          owner_email: string;
          owner_status: string;
        }[];
      };
      superadmin_set_company_segment: {
        Args: {
          p_activate_owner?: boolean;
          p_company_id: string;
          p_modules: Json;
          p_segment: string;
        };
        Returns: undefined;
      };
      superadmin_update_subscription: {
        Args: {
          _company_id: string;
          _contract_address?: string;
          _expires_at: string;
          _justification: string;
          _notes: string;
          _owner_document?: string;
          _owner_email?: string;
          _owner_name?: string;
          _owner_phone?: string;
          _plan_code: string;
          _status: string;
        };
        Returns: undefined;
      };
      superadmin_verify_access: {
        Args: { _record_audit?: boolean };
        Returns: Json;
      };
      switch_active_company: {
        Args: { p_target_company_id: string };
        Returns: string;
      };
      text_eq_uuid: { Args: { a: string; b: string }; Returns: boolean };
      toggle_product_favorite: {
        Args: { _product_id: string };
        Returns: boolean;
      };
      transfer_between_accounts_tx: {
        Args: {
          _amount: number;
          _description?: string;
          _from_account_id: string;
          _idempotency_key?: string;
          _to_account_id: string;
        };
        Returns: Json;
      };
      transition_omnichannel_order_tx: {
        Args: {
          p_actor?: string;
          p_cancel_items?: Json;
          p_company_id: string;
          p_idempotency_key?: string;
          p_new_status: string;
          p_order_id: string;
          p_reason?: string;
          p_request_hash?: string;
        };
        Returns: Json;
      };
      update_company_member: {
        Args: { _member_id: string; _role_id: string; _status: string };
        Returns: undefined;
      };
      upsert_company_role: {
        Args: {
          _can_configure_company: boolean;
          _can_manage_products: boolean;
          _can_move_stock: boolean;
          _can_sell: boolean;
          _can_view_costs: boolean;
          _can_view_profits: boolean;
          _cancel_sale_mode: string;
          _close_cash_mode: string;
          _discount_mode: string;
          _manage_users_mode: string;
          _max_discount_percent: number;
          _name: string;
          _role_id: string;
        };
        Returns: string;
      };
      uuid_eq_text: { Args: { a: string; b: string }; Returns: boolean };
      validate_integration_license: {
        Args: { _company_id: string; _required_scope?: string };
        Returns: Json;
      };
      verify_fiscal_homologation_tx: {
        Args: {
          p_company_id: string;
          p_evidence: string;
          p_provider_code: string;
        };
        Returns: Json;
      };
    };
    Enums: {
      payment_method: "dinheiro" | "pix" | "debito" | "credito";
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      payment_method: ["dinheiro", "pix", "debito", "credito"],
    },
  },
} as const;
