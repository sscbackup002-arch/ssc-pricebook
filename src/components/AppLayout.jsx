import React, { useState } from 'react';

const AppLayout = ({ children, activeTab, setActiveTab }) => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // รายการเมนูหลัก
  const navItems = [
    { id: 'products', label: 'รายการสินค้า', icon: '📦' },
    { id: 'calculator', label: 'คำนวณราคา', icon: '🧮' },
    { id: 'settings', label: 'ตั้งค่าระบบ', icon: '⚙️' },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row font-sans text-slate-800">
      {/* 💻 Sidebar สำหรับจอคอมพิวเตอร์ (Desktop Header/Sidebar) */}
      <aside className="hidden md:flex flex-col w-64 bg-white border-r border-slate-200 sticky top-0 h-screen z-30 shadow-sm">
        {/* Brand Logo */}
        <div className="p-6 border-b border-slate-100 flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-white text-xl font-bold shadow-md shadow-blue-200">
            P
          </div>
          <div>
            <h1 className="font-bold text-slate-900 leading-tight">PriceBook</h1>
            <p className="text-xs text-slate-400 font-medium">ระบบจัดการราคาสินค้า</p>
          </div>
        </div>

        {/* Navigation Menu */}
        <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab && setActiveTab(item.id)}
                className={`w-full flex items-center space-x-3 px-4 py-3 rounded-xl font-medium text-sm transition-all duration-150 ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/25 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="text-lg">{item.icon}</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* 📱 Header สำหรับจอ มือถือ (Mobile App Header) */}
      <header className="md:hidden bg-white border-b border-slate-200 px-4 py-3 sticky top-0 z-30 flex items-center justify-between shadow-sm">
        <div className="flex items-center space-x-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white text-base font-bold">
            P
          </div>
          <span className="font-bold text-slate-900">PriceBook</span>
        </div>
        <span className="text-xs px-2.5 py-1 bg-blue-50 text-blue-600 rounded-full font-medium border border-blue-100">
          Online
        </span>
      </header>

      {/* 📱 / 💻 พื้นที่เนื้อหาหลัก (Main Content Area) */}
      <main className="flex-1 p-4 md:p-8 max-w-6xl mx-auto w-full pb-24 md:pb-8">
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 md:p-6 min-h-[calc(100vh-6rem)]">
          {children}
        </div>
      </main>

      {/* 📱 Bottom Navigation Bar สำหรับมือถือ */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200 flex justify-around py-2 px-2 z-40 shadow-lg">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab && setActiveTab(item.id)}
              className={`flex-1 flex flex-col items-center py-1 px-2 rounded-xl transition-all ${
                isActive ? 'text-blue-600 font-bold' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <span className="text-xl mb-0.5">{item.icon}</span>
              <span className="text-[11px] font-medium">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};

export default AppLayout;
