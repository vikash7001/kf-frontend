import React, { useState } from 'react';


import Dashboard from './Dashboard';
import PurchaseVoucher from './PurchaseVoucher';
import SalesVoucher from './SalesVoucher';
import SalesReturn from './SalesReturn';
import StockView from './StockView';
import ImageViewer from './ImageViewer';
import ManageImages from './ManageImages';
import StockTransfer from './StockTransfer';
import ViewIncoming from './ViewIncoming';
import ViewSales from './ViewSales';
import CustomerReport from './CustomerReport';
import OwnerReport from './OwnerReport';
import TallyPurchase from './TallyPurchase';
import ViewTransfers from './ViewTransfers';
import RateList from './RateList';

import CategoryMaster from './CategoryMaster';
import SeriesMaster from './SeriesMaster';
import ProductMaster from './ProductMaster';
import CustomerMaster from './CustomerMaster';
import FollowUps from './FollowUps';
import StockPlanner from './StockPlanner';

import ItemDetails from './ItemDetails';
import OnlineEnablement from './OnlineEnablement';
import OnlineStockView from './OnlineStockView';
import OnlineSkuPendingAmazon from './OnlineSkuPendingAmazon';
import OnlineSkuManager from './OnlineSkuManager';



import BarcodeDesign from './BarcodeDesign';
import CreateBarcode from './CreateBarcode';
import BarcodeLookup from './BarcodeLookup';

export default function AdminDashboard({ user }) {

  const [screen, setScreen] = useState('dashboard');

  // owner-only screens (the server checks too)
  const isOwner = String(user?.UserName || user?.username || '').trim().toLowerCase() === 'vikash';

  // Collapsible sections
  const [openSections, setOpenSections] = useState({
    CORE: true,
    IMAGES: false,
    MASTERS: false,
    REPORTS: false,
    ONLINE: false
  });

  function toggleSection(title) {
    setOpenSections(prev => ({
      ...prev,
      [title]: !prev[title]
    }));
  }

  /* ================= SCREEN MAPPING ================= */

  const screens = {

    // CORE
    dashboard: <Dashboard user={user} onOpen={setScreen} />,
    purchase: <PurchaseVoucher user={user} />,
    sales: <SalesVoucher user={user} />,
    salesReturn: <SalesReturn />,
    stock: <StockView user={user} />,
    transfer: <StockTransfer user={user} />,
    planner: <StockPlanner />,


    // BARCODE
    createBarcode: <CreateBarcode />,
    barcodeDesign: <BarcodeDesign />,
    barcodeLookup: <BarcodeLookup />,

    // IMAGES
    images: <ImageViewer user={user} />,
    manageImages: <ManageImages user={user} />,

    // MASTERS
    category: <CategoryMaster />,
    series: <SeriesMaster />,
    product: <ProductMaster />,
    customer: <CustomerMaster />,
    rateList: <RateList />,

    // CUSTOMERS
    followUps: <FollowUps />,

    // REPORTS
    viewIncoming: <ViewIncoming />,
    viewSales: <ViewSales />,
    customerReport: <CustomerReport />,
    ...(isOwner ? { ownerReport: <OwnerReport />, ownerSeriesReport: <OwnerReport key="series" by="series" /> } : {}),
    viewTransfers: <ViewTransfers />,
    tallyPurchase: <TallyPurchase />,
    itemDetails: (
      <ItemDetails
        onExit={() => setScreen('stock')}
      />
    ),


    // ONLINE
    onlineEnablement: <OnlineEnablement />,
    onlineStock: <OnlineStockView />,
    onlineSkuAmazon: <OnlineSkuManager marketplace="AMAZON" />,
    onlineSkuPendingAmazon: <OnlineSkuPendingAmazon />
  };

  /* ================= SIDEBAR SECTIONS ================= */

  const sections = [
    {
      title: "CORE",
      items: [
        { key: 'dashboard', label: 'Dashboard' },
        { key: 'purchase', label: 'Purchase' },
        { key: 'sales', label: 'Sales' },
        { key: 'salesReturn', label: 'Sales Return' },
        { key: 'stock', label: 'Stock' },
        { key: 'transfer', label: 'Stock Transfer' },
        { key: 'planner', label: 'Stock Planner' },
      ]
    },
    {
      title: "CUSTOMERS",
      items: [
        { key: 'followUps', label: 'Follow-ups' },
      ]
    },
    {
      title: "BARCODE",
      items: [
        { key: 'createBarcode', label: 'Create Barcode' },
        { key: 'barcodeLookup', label: 'Barcode Lookup / Reprint' },
        { key: 'barcodeDesign', label: 'Barcode Design & Printer' },
      ]
    },

    {
      title: "IMAGES",
      items: [
        { key: 'images', label: 'Images' },
        { key: 'manageImages', label: 'Manage Images' },
      ]
    },
    {
      title: "MASTERS",
      items: [
        { key: 'category', label: 'Category' },
        { key: 'series', label: 'Series' },
        { key: 'product', label: 'Product' },
        { key: 'customer', label: 'Customer' },
        { key: 'rateList', label: 'Rate List' },
      ]
    },
    {
      title: "REPORTS",
      items: [
        { key: 'viewIncoming', label: 'View Purchase' },
        { key: 'viewSales', label: 'View Sales' },
        { key: 'customerReport', label: 'Customer' },
        ...(isOwner ? [{ key: 'ownerReport', label: 'Category × Month' }, { key: 'ownerSeriesReport', label: 'Series × Month' }] : []),
        { key: 'viewTransfers', label: 'Stock Transfers' },
        { key: 'tallyPurchase', label: 'Tally: Sales → Purchase' },
        { key: 'itemDetails', label: 'Item Details' },
      ]
    },

    {
      title: "ONLINE",
      items: [
        { key: 'onlineEnablement', label: 'Online Enablement' },
        { key: 'onlineStock', label: 'Online Stock' },
        { key: 'onlineSkuAmazon', label: 'Amazon SKU' },
        { key: 'onlineSkuPendingAmazon', label: 'Pending SKUs' },
      ]
    }
  ];

  return (
    <div className="erp-layout">

      {/* ================= HEADER ================= */}
      <div className="erp-header">
        <div>KARNI FASHIONS ERP</div>
        <div>Welcome {user?.username || 'Admin'}</div>
      </div>

      {/* ================= BODY ================= */}
      <div className="erp-body">

        {/* ================= SIDEBAR ================= */}
        <aside className="erp-sidebar">
          {sections.map(section => (
            <div key={section.title}>

              {/* Section Title */}
              <div
                className="sidebar-section-title"
                onClick={() => toggleSection(section.title)}
                style={{
                  cursor: "pointer",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center"
                }}
              >
                <span>{section.title}</span>
                <span>{openSections[section.title] ? "▾" : "▸"}</span>
              </div>

              {/* Section Items */}
              {openSections[section.title] &&
                section.items.map(item => (
                  <div
                    key={item.key}
                    onClick={() => setScreen(item.key)}
                    className={`sidebar-item ${screen === item.key ? 'active' : ''}`}
                  >
                    {item.label}
                  </div>
                ))
              }

            </div>
          ))}
        </aside>

        {/* ================= CONTENT ================= */}
        <main className="erp-content">
          {screens[screen] || <div>Select a module</div>}
        </main>

      </div>
    </div>
  );
}
