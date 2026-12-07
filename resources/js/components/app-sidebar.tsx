import { Link, usePage } from '@inertiajs/react';
import {
    ArrowLeftRight,
    BookOpen,
    Building2,
    CreditCard,
    FileText,
    FolderGit2,
    LayoutGrid,
    Settings,
    Users,
    UsersRound,
} from 'lucide-react';
import AppLogo from '@/components/app-logo';
import { NavFooter } from '@/components/nav-footer';
import { NavMain } from '@/components/nav-main';
import { NavUser } from '@/components/nav-user';
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
} from '@/components/ui/sidebar';
import { useTranslation } from '@/context/language-context';
import type { NavItem } from '@/types';

export function AppSidebar() {
    const { auth, current_tenant, settings, tenant_profile } = usePage().props as any;
    const { t } = useTranslation();

    const userPermissions: string[] = auth?.user?.permissions || [];
    const userRoles: string[] = auth?.user?.roles || [];
    const userTenantId = auth?.user?.tenant_id;

    // Helper Spatie Permission
    const can = (permission: string) => userPermissions.includes(permission);
    const hasRole = (role: string) => userRoles.includes(role);

    // Penentuan Konteks Platform Central vs Tenant
    const isCentralUser =
        !userTenantId &&
        (hasRole('superadmin') ||
            userPermissions.some((p) => p.startsWith('central.')));
    const isTenantUser =
        !isCentralUser && Boolean(current_tenant || userTenantId);

    const mainNavItems: NavItem[] = [];

    const currentPathSlug = typeof window !== 'undefined' ? window.location.pathname.split('/')[1] : '';
    const activeTenantSlug =
        current_tenant?.slug || (userTenantId ? currentPathSlug : null);

    const activeTenantName =
        current_tenant?.name ||
        auth?.user?.tenant_name ||
        auth?.user?.tenant?.name ||
        t('Tenant Portal');

    // ----------------------------------------------------
    // SHARING LOGO GENERAL SETTINGS KHUSUS TENANT
    // ----------------------------------------------------
    const showTenantLogo = settings?.doc_show_logo === '1' || settings?.doc_show_logo === undefined;

    // Ambil logo dari tenant_profile (Spatie), current_tenant, atau null
    const rawTenantLogo = tenant_profile?.logo || current_tenant?.logo || current_tenant?.logo_url || null;

    // Hanya gunakan logo khusus tenant jika flag showTenantLogo aktif
    const activeTenantLogo = isTenantUser && showTenantLogo ? rawTenantLogo : null;

    if (isTenantUser) {
        // ----------------------------------------------------
        // TENANT WORKSPACE NAVIGATION (Disaring dengan tenant.*)
        // ----------------------------------------------------

        // 1. Dashboard Tenant
        if (can('tenant.dashboard.view')) {
            mainNavItems.push({
                title: 'Dashboard',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/dashboard`
                    : '/dashboard',
                icon: LayoutGrid,
            });
        }

        // 2. Inventory Management
        const inventoryChildren = [];

        if (can('tenant.skus.view')) {
            inventoryChildren.push({
                title: 'SKUs',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/inventory/skus`
                    : '#',
            });
        }

        if (can('tenant.products.view')) {
            inventoryChildren.push({
                title: 'Products',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/inventory/products`
                    : '#',
            });
        }

        if (can('tenant.categories.view')) {
            inventoryChildren.push({
                title: 'Categories',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/inventory/categories`
                    : '#',
            });
        }

        if (can('tenant.units.view')) {
            inventoryChildren.push({
                title: 'UoM (Units)',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/inventory/units`
                    : '#',
            });
        }

        if (inventoryChildren.length > 0) {
            mainNavItems.push({
                title: 'Inventory Management',
                href: inventoryChildren[0].href,
                icon: Building2,
                children: inventoryChildren,
            });
        }

        // 3. Warehouse & Stocks
        const warehouseChildren = [];

        if (can('tenant.warehouses.view')) {
            warehouseChildren.push({
                title: 'Warehouses',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/warehouses`
                    : '#',
            });
        }

        if (can('tenant.stock_locations.view')) {
            warehouseChildren.push({
                title: 'Rack & Stock Location',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/stock-locations`
                    : '#',
            });
        }

        if (can('tenant.stock_opname.view')) {
            warehouseChildren.push({
                title: 'Stock Opname',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/stock-opname`
                    : '#',
            });
        }

        if (warehouseChildren.length > 0) {
            mainNavItems.push({
                title: 'Warehouse & Stocks',
                href: warehouseChildren[0].href,
                icon: Building2,
                children: warehouseChildren,
            });
        }

        // 4. Transactions
        const transactionChildren = [];

        if (can('tenant.inbound.view')) {
            transactionChildren.push({
                title: 'Inbound Management',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/transactions/inbound`
                    : '#',
            });
        }

        if (can('tenant.outbound.view')) {
            transactionChildren.push({
                title: 'Outbound Management',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/transactions/outbound`
                    : '#',
            });
        }

        if (can('tenant.stock_transfer.view')) {
            transactionChildren.push({
                title: 'Stock Transfer',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/transactions/stock-transfer`
                    : '#',
            });
        }

        if (transactionChildren.length > 0) {
            mainNavItems.push({
                title: 'Transaction',
                href: transactionChildren[0].href,
                icon: ArrowLeftRight,
                children: transactionChildren,
            });
        }

        // 5. Contact
        const contactChildren = [];

        if (can('tenant.contacts.customers.view')) {
            contactChildren.push({
                title: 'Customer',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/contacts/customers`
                    : '#',
            });
        }

        if (can('tenant.contacts.suppliers.view')) {
            contactChildren.push({
                title: 'Supplier',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/contacts/suppliers`
                    : '#',
            });
        }

        if (contactChildren.length > 0) {
            mainNavItems.push({
                title: 'Contact',
                href: contactChildren[0].href,
                icon: Users,
                children: contactChildren,
            });
        }

        // 6. Reports
        const reportChildren = [];

        if (can('tenant.stock_summary.view')) {
            reportChildren.push({
                title: 'Stock Summary Report',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/reports/stock-summary`
                    : '#',
            });
        }

        if (can('tenant.stock_movement.view')) {
            reportChildren.push({
                title: 'Stock Movement',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/reports/stock-movement`
                    : '#',
            });
        }

        if (can('tenant.valuation_asset.view')) {
            reportChildren.push({
                title: 'Valuation & Asset Report',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/reports/valuation-asset`
                    : '#',
            });
        }

        if (can('tenant.inbound_outbound.view')) {
            reportChildren.push({
                title: 'Inbound / Outbound Summary',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/reports/inbound-outbound`
                    : '#',
            });
        }

        if (reportChildren.length > 0) {
            mainNavItems.push({
                title: 'Reports',
                href: reportChildren[0].href,
                icon: FileText,
                children: reportChildren,
            });
        }

        // 7. Tenant Settings
        const settingsChildren = [];

        if (can('tenant.company_profile.view')) {
            settingsChildren.push({
                title: 'Company Profile',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/settings/company-profile`
                    : '#',
            });
        }

        if (can('tenant.general_settings.view')) {
            settingsChildren.push({
                title: 'General Settings',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/settings/general-settings`
                    : '#',
            });
        }

        if (can('tenant.users.view') || can('tenant.roles.view')) {
            settingsChildren.push({
                title: 'User & Roles',
                href: activeTenantSlug
                    ? `/${activeTenantSlug}/settings/users-roles`
                    : '#',
            });
        }

        if (settingsChildren.length > 0) {
            mainNavItems.push({
                title: 'Settings',
                href: settingsChildren[0].href,
                icon: Settings,
                children: settingsChildren,
            });
        }
    } else {
        // ----------------------------------------------------
        // CENTRAL PLATFORM NAVIGATION
        // ----------------------------------------------------
        if (can('central.dashboard.view') || hasRole('superadmin')) {
            mainNavItems.push({
                title: 'Dashboard',
                href: '/dashboard',
                icon: LayoutGrid,
            });
        }

        if (can('central.tenants.view') || hasRole('superadmin')) {
            mainNavItems.push({
                title: 'Tenants',
                href: '/tenants',
                icon: Building2,
            });
        }

        if (can('central.users.view') || hasRole('superadmin')) {
            mainNavItems.push({
                title: 'Users',
                href: '/users',
                icon: UsersRound,
            });
        }

        if (can('central.roles.view') || hasRole('superadmin')) {
            mainNavItems.push({
                title: 'Roles & Permissions',
                href: '/roles',
                icon: FolderGit2,
            });
        }

        if (can('central.plans.view') || hasRole('superadmin')) {
            mainNavItems.push({
                title: 'Plans & Features',
                href: '/plans',
                icon: LayoutGrid,
            });
        }

        if (can('central.subscriptions.view') || hasRole('superadmin')) {
            mainNavItems.push({
                title: 'Subscriptions',
                href: '/subscriptions',
                icon: CreditCard,
            });
        }
    }

    const footerNavItems: NavItem[] = [
        {
            title: 'Repository',
            href: 'https://github.com/dzulfikar05/omni-warehouse',
            icon: FolderGit2,
        },
        {
            title: 'Documentation',
            href: 'https://laravel.com/docs',
            icon: BookOpen,
        },
    ];

    return (
        <Sidebar collapsible="icon" variant="inset">
            <SidebarHeader>
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton size="lg" asChild>
                            <Link
                                href={
                                    isTenantUser && activeTenantSlug
                                        ? `/${activeTenantSlug}/dashboard`
                                        : '/dashboard'
                                }
                                prefetch
                            >
                                <AppLogo
                                    size="sm"
                                    logoUrl={activeTenantLogo} // Mengirim URL logo khusus tenant jika aktif
                                    tenantName={
                                        isTenantUser
                                            ? activeTenantName
                                            : 'OmniWarehouse'
                                    }
                                />
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>

            <SidebarContent>
                <NavMain items={mainNavItems} />
            </SidebarContent>

            <SidebarFooter>
                <NavFooter items={footerNavItems} className="mt-auto" />
                <NavUser />
            </SidebarFooter>
        </Sidebar>
    );
}
