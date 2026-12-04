export type Json =
  | string
  | number
  | boolean
  | null

  | { [key: string]: Json | undefined }
  | Json[];

type TableDef<
  Row extends Record<string, unknown>,
  Insert extends Record<string, unknown> = Partial<Row>,
  Update extends Record<string, unknown> = Partial<Row>,
> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "14.18";
  };
  public: {
    Tables: {
      api_keys: TableDef<{
        id: string;
        company_id: string;
        name: string;
        key_prefix: string;
        key_hash: string;
        scopes: string[];
        active: boolean;
        last_used_at: string | null;
        created_at: string;
      }>;
      audit_logs: TableDef<{
        id: string;
        company_id: string | null;
        user_id: string | null;
        action: string;
        details: Json;
        created_at: string;
      }>;
      bank_accounts: TableDef<{
        id: string;
        company_id: string;
        name: string;
        bank_name: string | null;
        initial_balance: number;
        current_balance: number;
        active: boolean;
        created_at: string;
      }>;
      card_receivables: TableDef<{
        id: string;
        company_id: string;
        sale_id: string | null;
        brand: string;
        modality: string;
        installments: number;
        gross_amount: number;
        fee_percent: number;
        net_amount: number;
        expected_date: string;
        settled: boolean;
        settled_at: string | null;
        bank_account_id: string | null;
        created_at: string;
      }>;
      cash_movements: TableDef<{
        id: string;
        company_id: string | null;
        session_id: string;
        kind: string;
        type: string | null;
        amount: number;
        reason: string | null;
        created_at: string;
        user_id: string | null;
      }>;
      cash_registers: TableDef<{
        id: string;
        company_id: string;
        name: string;
        terminal_code: string;
        active: boolean;
        created_at: string;
      }>;
      cash_sessions: TableDef<{
        id: string;
        company_id: string | null;
        user_id: string;
        opened_at: string;
        opening_amount: number;
        closed_at: string | null;
        counted_amount: number | null;
        expected_amount: number | null;
        difference_amount: number | null;
        status: string;
        notes: string | null;
        register_id: string | null;
        terminal_name: string | null;
        shift_label: string;
        blind_closing: boolean;
        difference_justification: string | null;
        manager_reviewed_by: string | null;
        manager_reviewed_at: string | null;
        manager_review_notes: string | null;
      }>;
      companies: TableDef<{
        id: string;
        name: string;
        logo_url: string | null;
        created_at: string;
        phone: string | null;
        pix_key: string | null;
        address: string | null;
        city_state: string | null;
        receipt_footer: string | null;
        manager_pin: string | null;
        business_segment: string;
        enabled_modules: Json;
        offline_enabled: boolean;
        offline_max_hours: number;
        offline_max_sales: number;
      }>;
      company_invites: TableDef<{
        id: string;
        company_id: string;
        email: string;
        full_name: string | null;
        role_id: string;
        token: string;
        invited_by: string | null;
        status: string;
        created_at: string;
      }>;
      company_roles: TableDef<{
        id: string;
        company_id: string;
        slug: string;
        name: string;
        is_system: boolean;
        can_sell: boolean;
        can_manage_products: boolean;
        can_move_stock: boolean;
        can_view_costs: boolean;
        cancel_sale_mode: string;
        discount_mode: string;
        max_discount_percent: number;
        close_cash_mode: string;
        can_view_profits: boolean;
        manage_users_mode: string;
        can_configure_company: boolean;
        created_at: string;
      }>;
      cost_centers: TableDef<{
        id: string;
        company_id: string;
        name: string;
        type: string;
        active: boolean;
        created_at: string;
      }>;
      customer_credits: TableDef<{
        id: string;
        company_id: string;
        customer_key: string;
        customer_name: string;
        balance: number;
        updated_at: string;
      }>;
      customer_ledger: TableDef<{
        id: string;
        company_id: string;
        customer_id: string;
        kind: string;
        amount: number;
        points: number;
        description: string | null;
        due_date: string | null;
        settled: boolean;
        created_at: string;
      }>;
      customers: TableDef<{
        id: string;
        company_id: string;
        full_name: string;
        phone: string | null;
        email: string | null;
        document: string | null;
        birth_date: string | null;
        address: string | null;
        neighborhood: string | null;
        city: string | null;
        delivery_notes: string | null;
        preferences: string | null;
        points_balance: number;
        cashback_balance: number;
        credit_limit: number;
        fiado_balance: number;
        consent_marketing: boolean;
        anonymized_at: string | null;
        created_at: string;
        updated_at: string;
      }>;
      discount_coupons: TableDef<{
        id: string;
        company_id: string;
        code: string;
        description: string | null;
        discount_type: string;
        discount_value: number;
        min_order_value: number;
        max_uses: number | null;
        used_count: number;
        expires_at: string | null;
        active: boolean;
        created_at: string;
      }>;
      financial_entries: TableDef<{
        id: string;
        company_id: string;
        kind: string;
        expense_type: string;
        category: string;
        cost_center_id: string | null;
        bank_account_id: string | null;
        description: string;
        party_name: string | null;
        document_number: string | null;
        amount: number;
        due_date: string;
        paid: boolean;
        paid_at: string | null;
        reconciled: boolean;
        reconciled_at: string | null;
        notes: string | null;
        created_at: string;
      }>;
      fiscal_documents: TableDef<{
        id: string;
        company_id: string;
        sale_id: string | null;
        doc_model: string;
        environment: string;
        series: number;
        doc_number: number;
        access_key: string | null;
        protocol_number: string | null;
        status: string;
        rejection_reason: string | null;
        customer_document: string | null;
        customer_name: string | null;
        total_amount: number;
        xml_authorized: string | null;
        xml_cancellation: string | null;
        cancellation_reason: string | null;
        cancellation_protocol: string | null;
        cancelled_at: string | null;
        issued_at: string;
        created_at: string;
      }>;
      fiscal_settings: TableDef<{
        company_id: string;
        fiscal_enabled: boolean;
        environment: string;
        provider: string;
        provider_token_hint: string | null;
        cnpj: string | null;
        ie: string | null;
        im: string | null;
        legal_name: string | null;
        trade_name: string | null;
        uf: string;
        city_ibge_code: string | null;
        zip_code: string | null;
        street: string | null;
        street_number: string | null;
        neighborhood: string | null;
        tax_regime: string;
        nfce_enabled: boolean;
        nfce_series: number;
        nfce_next_number: number;
        nfce_csc_id: string | null;
        nfce_csc_token: string | null;
        nfe_enabled: boolean;
        nfe_series: number;
        nfe_next_number: number;
        cert_subject: string | null;
        cert_expires_at: string | null;
        cert_status: string;
        accountant_validated: boolean;
        accountant_name: string | null;
        accountant_crc: string | null;
        updated_at: string;
      }>;
      gift_cards: TableDef<{
        id: string;
        company_id: string;
        code: string;
        initial_balance: number;
        current_balance: number;
        customer_name: string | null;
        active: boolean;
        expires_at: string | null;
        created_at: string;
      }>;
      hardware_profiles: TableDef<{
        company_id: string;
        scale_enabled: boolean;
        scale_protocol: string;
        scale_baud_rate: number;
        scale_barcode_mode: string;
        drawer_enabled: boolean;
        drawer_open_on_cash: boolean;
        drawer_escpos_hex: string;
        updated_at: string;
      }>;
      integration_connections: TableDef<{
        id: string;
        company_id: string;
        provider: string;
        category: string;
        display_name: string;
        config: Json;
        active: boolean;
        last_sync_at: string | null;
        last_sync_status: string | null;
        updated_at: string;
      }>;
      offline_sync_logs: TableDef<{
        id: string;
        company_id: string;
        terminal_id: string;
        client_operation_id: string;
        operation_type: string;
        status: string;
        payload: Json;
        conflict_details: string | null;
        resolved_by: string | null;
        resolved_at: string | null;
        created_at: string;
      }>;
      payment_fee_configs: TableDef<{
        id: string;
        company_id: string;
        payment_method: string;
        fee_percent: number;
        extra_installment_percent: number;
        settlement_days: number;
      }>;
      pix_charges: TableDef<{
        id: string;
        company_id: string;
        sale_id: string | null;
        txid: string;
        provider: string;
        amount: number;
        copy_paste: string;
        qr_code_base64: string | null;
        status: string;
        payer_name: string | null;
        payer_document: string | null;
        expires_at: string;
        paid_at: string | null;
        created_at: string;
      }>;
      product_barcodes: TableDef<{
        id: string;
        company_id: string;
        product_id: string;
        barcode: string;
        label: string | null;
        created_at: string;
      }>;
      product_batches: TableDef<{
        id: string;
        company_id: string;
        product_id: string;
        batch_number: string;
        expiration_date: string | null;
        quantity: number;
        created_at: string;
      }>;
      product_brands: TableDef<{
        id: string;
        company_id: string;
        name: string;
        active: boolean;
        created_at: string;
      }>;
      product_categories: TableDef<{
        id: string;
        company_id: string;
        name: string;
        parent_id: string | null;
        active: boolean;
        created_at: string;
      }>;
      product_fiscal_profiles: TableDef<{
        id: string;
        company_id: string;
        product_id: string;
        ncm: string;
        cest: string | null;
        cfop_internal: string;
        cfop_interstate: string;
        origin_code: number;
        csosn: string | null;
        cst_icms: string | null;
        icms_rate: number;
        pis_cst: string;
        cofins_cst: string;
        updated_at: string;
      }>;
      product_price_history: TableDef<{
        id: string;
        company_id: string;
        product_id: string;
        changed_by: string | null;
        old_price: number | null;
        new_price: number | null;
        old_cost: number | null;
        new_cost: number | null;
        created_at: string;
      }>;
      product_variants: TableDef<{
        id: string;
        company_id: string;
        product_id: string;
        name: string;
        sku: string | null;
        barcode: string | null;
        price: number | null;
        stock: number;
        active: boolean;
        created_at: string;
      }>;
      products: TableDef<{
        id: string;
        company_id: string | null;
        name: string;
        barcode: string | null;
        category: string;
        price: number;
        cost: number;
        cost_price: number;
        stock: number;
        min_stock: number;
        active: boolean;
        is_demo: boolean;
        image_url: string | null;
        created_at: string;
        updated_at: string;
        is_favorite: boolean;
        category_id: string | null;
        subcategory: string | null;
        brand_id: string | null;
        brand_name: string | null;
        sku: string | null;
        unit: string;
        is_weighted: boolean;
        location: string | null;
        ideal_stock: number;
      }>;
      purchase_order_items: TableDef<{
        id: string;
        company_id: string;
        purchase_order_id: string;
        product_id: string;
        product_name: string;
        quantity: number;
        received_quantity: number;
        returned_quantity: number;
        unit_cost: number;
        created_at: string;
      }>;
      purchase_orders: TableDef<{
        id: string;
        company_id: string;
        order_number: number;
        supplier_id: string | null;
        supplier_name: string;
        status: string;
        invoice_number: string | null;
        invoice_key: string | null;
        total_amount: number;
        due_date: string | null;
        notes: string | null;
        received_at: string | null;
        created_at: string;
      }>;
      rate_limits: TableDef<{
        user_id: string;
        action: string;
        window_start: string;
        request_count: number;
      }>;
      receipt_settings: TableDef<{
        company_id: string;
        store_name: string;
        cnpj: string | null;
        address: string | null;
        phone: string | null;
        logo_url: string | null;
        paper_width: string;
        footer_message: string;
        show_barcode: boolean;
        printer_name: string | null;
        silent_print: boolean;
        auto_print_on_sale: boolean;
        next_receipt_number: number;
        updated_at: string;
        pix_key: string | null;
        city: string | null;
      }>;
      saas_announcements: TableDef<{
        id: string;
        title: string;
        message: string;
        severity: string;
        target_company_id: string | null;
        active: boolean;
        created_by: string | null;
        created_at: string;
      }>;
      saas_billing_settings: TableDef<{
        id: number;
        receiver_name: string;
        receiver_city: string;
        bank_name: string;
        pix_key_type: string;
        pix_key: string;
        gateway_provider: string;
        webhook_active: boolean;
        support_whatsapp: string;
        updated_at: string;
      }>;
      saas_changelog: TableDef<{
        id: string;
        version: string;
        title: string;
        summary: string;
        release_type: string;
        published_at: string;
      }>;
      saas_coupons: TableDef<{
        id: string;
        code: string;
        description: string;
        discount_percent: number;
        max_uses: number | null;
        used_count: number;
        valid_until: string | null;
        active: boolean;
        created_at: string;
      }>;
      saas_feature_requests: TableDef<{
        id: string;
        company_id: string;
        title: string;
        description: string;
        votes: number;
        status: string;
        created_at: string;
      }>;
      saas_invoices: TableDef<{
        id: string;
        company_id: string;
        plan_code: string;
        amount: number;
        discount_amount: number;
        final_amount: number;
        status: string;
        payment_method: string;
        gateway_event_id: string | null;
        due_date: string;
        paid_at: string | null;
        created_at: string;
      }>;
      saas_plans: TableDef<{
        id: string;
        code: string;
        name: string;
        monthly_price: number;
        max_registers: number;
        max_users: number;
        fiscal_included: boolean;
        active: boolean;
        created_at: string;
        setup_fee: number;
        badge_label: string | null;
        ideal_for: string | null;
        sort_order: number;
        price_suffix: string;
        setup_fee_label: string | null;
        features: Json;
      }>;
      saas_subscriptions: TableDef<{
        id: string;
        company_id: string;
        plan_code: string;
        status: string;
        expires_at: string | null;
        notes: string | null;
        app_version: string;
        last_seen_at: string | null;
        updated_at: string;
        owner_name: string | null;
        owner_document: string | null;
        owner_phone: string | null;
        owner_email: string | null;
        contract_address: string | null;
        billing_cycle: string;
        auto_renew: boolean;
        trial_ends_at: string | null;
        grace_until: string | null;
        applied_coupon: string | null;
        discount_percent: number;
        gateway_customer_id: string | null;
        gateway_subscription_id: string | null;
      }>;
      saas_support_tickets: TableDef<{
        id: string;
        company_id: string;
        user_email: string;
        category: string;
        subject: string;
        description: string;
        priority: string;
        status: string;
        admin_reply: string | null;
        created_at: string;
        updated_at: string;
      }>;
      saas_system_logs: TableDef<{
        id: string;
        company_id: string | null;
        log_type: string;
        app_version: string;
        title: string;
        details: string | null;
        resolved: boolean;
        created_at: string;
      }>;
      sale_items: {
        Row: {
          id: string;
          company_id: string | null;
          sale_id: string;
          product_id: string;
          product_name: string;
          quantity: number;
          unit_price: number;
          unit_cost_at_sale: number;
          price: number;
          total: number;
          refunded_qty: number;
        };
        Insert: Partial<{
          id: string;
          company_id: string | null;
          sale_id: string;
          product_id: string;
          product_name: string;
          quantity: number;
          unit_price: number;
          unit_cost_at_sale: number;
          price: number;
          total: number;
          refunded_qty: number;
        }>;
        Update: Partial<{
          id: string;
          company_id: string | null;
          sale_id: string;
          product_id: string;
          product_name: string;
          quantity: number;
          unit_price: number;
          unit_cost_at_sale: number;
          price: number;
          total: number;
          refunded_qty: number;
        }>;
        Relationships: [
          {
            foreignKeyName: "sale_items_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
        ];
      };
      sale_payments: TableDef<{
        id: string;
        company_id: string;
        sale_id: string;
        payment_method: string | null;
        amount: number;
        installments: number;
        card_fee_percent: number;
        card_fee_amount: number;
        net_amount: number;
        reference_code: string | null;
        reconciled: boolean;
        reconciled_at: string | null;
        created_at: string;
        method: string | null;
      }>;
      sale_refund_items: TableDef<{
        id: string;
        refund_id: string;
        sale_item_id: string;
        product_id: string;
        quantity: number;
        unit_price: number;
        subtotal: number;
        returned_to_stock: boolean;
      }>;
      sale_refunds: TableDef<{
        id: string;
        company_id: string;
        sale_id: string;
        operator_id: string;
        authorized_by_role: string;
        refund_type: string;
        refunded_amount: number;
        refund_reason: string;
        idempotency_key: string | null;
        created_at: string;
      }>;
      sales: TableDef<{
        id: string;
        number: number;
        company_id: string | null;
        session_id: string | null;
        user_id: string;
        subtotal: number;
        discount: number;
        total: number;
        total_amount: number;
        payment_method: string;
        amount_paid: number;
        change_amount: number;
        customer_name: string | null;
        customer_address: string | null;
        customer_phone: string | null;
        status: string;
        payment_status: string | null;
        cancel_reason: string | null;
        created_at: string;
        cash_session_id: string | null;
        idempotency_key: string | null;
        surcharge_amount: number;
        delivery_fee: number;
        service_fee: number;
        remaining_balance: number;
        split_people: number;
        receipt_number: number | null;
        print_count: number;
        last_printed_at: string | null;
        surcharge: number;
        remaining_amount: number;
        client_operation_id: string | null;
        synced_from_offline: boolean;
        offline_created_at: string | null;
      }>;
      security_logs: TableDef<{
        id: string;
        user_id: string | null;
        company_id: string | null;
        event_type: string;
        details: string | null;
        created_at: string;
      }>;
      segment_orders: TableDef<{
        id: string;
        company_id: string;
        segment: string;
        order_type: string;
        reference_label: string;
        customer_name: string | null;
        customer_phone: string | null;
        delivery_address: string | null;
        delivery_mode: string;
        size_or_variant: string | null;
        items_summary: string;
        total_amount: number;
        status: string;
        notes: string | null;
        created_at: string;
        updated_at: string;
      }>;
      stock_movements: TableDef<{
        id: string;
        company_id: string | null;
        product_id: string;
        kind: string;
        quantity: number;
        reason: string | null;
        sale_id: string | null;
        created_at: string;
      }>;
      superadmin_audit_logs: TableDef<{
        id: string;
        admin_user_id: string;
        admin_email: string;
        target_company_id: string | null;
        action: string;
        justification: string;
        metadata: Json;
        created_at: string;
      }>;
      supplier_payables: TableDef<{
        id: string;
        company_id: string;
        purchase_order_id: string | null;
        supplier_name: string;
        document_number: string | null;
        description: string | null;
        amount: number;
        due_date: string | null;
        paid: boolean;
        paid_at: string | null;
        created_at: string;
      }>;
      suppliers: TableDef<{
        id: string;
        company_id: string;
        name: string;
        trade_name: string | null;
        cnpj: string | null;
        phone: string | null;
        email: string | null;
        contact_name: string | null;
        category: string | null;
        payment_terms: string | null;
        notes: string | null;
        active: boolean;
        created_at: string;
      }>;
      user_profiles: TableDef<{
        id: string;
        company_id: string | null;
        role: string;
        status: string;
        created_at: string;
        full_name: string | null;
        email: string | null;
        role_id: string | null;
        is_superadmin: boolean;
      }>;
      webhook_deliveries: TableDef<{
        id: string;
        company_id: string;
        endpoint_id: string | null;
        event_type: string;
        payload: Json;
        response_status: number | null;
        response_body: string | null;
        success: boolean;
        created_at: string;
      }>;
      webhook_endpoints: TableDef<{
        id: string;
        company_id: string;
        name: string;
        url: string;
        secret: string;
        events: string[];
        active: boolean;
        failure_count: number;
        last_triggered_at: string | null;
        created_at: string;
      }>;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      adjust_stock: { Args: Record<string, unknown>; Returns: undefined };
      allocate_next_receipt_number: { Args: Record<string, unknown>; Returns: number };
      auth_company_id: { Args: Record<string, never>; Returns: string };
      can_access_support_company: { Args: Record<string, unknown>; Returns: boolean };
      cancel_sale: { Args: Record<string, unknown>; Returns: undefined };
      check_rate_limit: { Args: Record<string, unknown>; Returns: undefined };
      checkout_sale_v2: { Args: Record<string, unknown>; Returns: unknown };
      current_company_id: { Args: Record<string, never>; Returns: string };
      finalize_sale: { Args: Record<string, unknown>; Returns: Json };
      finalize_sale_v2: { Args: Record<string, unknown>; Returns: Json };
      get_company_cash_registers: { Args: Record<string, unknown>; Returns: Json };
      get_company_payment_fees: { Args: Record<string, unknown>; Returns: Json };
      get_my_company_id: { Args: Record<string, never>; Returns: string };
      get_my_permissions: { Args: Record<string, never>; Returns: Json };
      get_top_selling_products: { Args: Record<string, unknown>; Returns: unknown };
      invite_company_member: { Args: Record<string, unknown>; Returns: string };
      is_nexapdv_superadmin: { Args: Record<string, never>; Returns: boolean };
      is_superadmin: { Args: Record<string, never>; Returns: boolean };
      list_company_roles: { Args: Record<string, unknown>; Returns: Json };
      list_company_team: { Args: Record<string, unknown>; Returns: Json };
      process_sale_refund: { Args: Record<string, unknown>; Returns: Json };
      register_receipt_print: { Args: Record<string, unknown>; Returns: number };
      review_cash_session: { Args: Record<string, unknown>; Returns: undefined };
      revoke_member_sessions: { Args: Record<string, unknown>; Returns: undefined };
      seed_default_company_roles: { Args: Record<string, unknown>; Returns: undefined };
      set_manager_pin: { Args: Record<string, unknown>; Returns: undefined };
      superadmin_create_announcement: { Args: Record<string, unknown>; Returns: undefined };
      superadmin_get_overview: { Args: Record<string, never>; Returns: Json };
      superadmin_inspect_company: { Args: Record<string, unknown>; Returns: Json };
      superadmin_list_companies: { Args: Record<string, unknown>; Returns: unknown };
      superadmin_set_company_segment: { Args: Record<string, unknown>; Returns: undefined };
      superadmin_update_subscription: { Args: Record<string, unknown>; Returns: undefined };
      text_eq_uuid: { Args: Record<string, unknown>; Returns: boolean };
      toggle_product_favorite: { Args: Record<string, unknown>; Returns: boolean };
      update_company_member: { Args: Record<string, unknown>; Returns: undefined };
      upsert_company_role: { Args: Record<string, unknown>; Returns: string };
      uuid_eq_text: { Args: Record<string, unknown>; Returns: boolean };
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
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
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
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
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
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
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

export const Constants = {
  public: {
    Enums: {
      payment_method: ["dinheiro", "pix", "debito", "credito"],
    },
  },
} as const;