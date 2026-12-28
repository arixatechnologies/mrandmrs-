-- Application authentication and tenant checks run in our Next.js server.
-- These tables are not a public Supabase REST API. The table owner/backend
-- role retains access; anonymous and Supabase Auth browser roles do not.
DO $$
DECLARE
    app_table TEXT;
    browser_role TEXT;
BEGIN
    FOREACH app_table IN ARRAY ARRAY[
        'Business', 'Location', 'User', 'BusinessUser', 'Customer',
        'StaffMember', 'ServiceCategory', 'Service', 'ProductCategory',
        'Product', 'Appointment', 'AppointmentService', 'AppointmentStaff',
        'Sale', 'SaleItem', 'Invoice', 'Payment', 'StockBalance',
        'StockMovement', 'AuditLog', 'AuthSession', 'WorkspaceSnapshot',
        'InvoiceReceipt', 'MarketingSettings', 'MarketingEvent',
        'MarketingDelivery', 'MarketingSuppression', '_prisma_migrations'
    ] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', app_table);
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC', app_table);
        FOREACH browser_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = browser_role) THEN
                EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I', app_table, browser_role);
            END IF;
        END LOOP;
    END LOOP;
END
$$;
