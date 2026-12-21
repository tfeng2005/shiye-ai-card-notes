import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { Toaster } from '@/components/ui';
import { CardsPage } from '@/pages/CardsPage';
import { AIPage } from '@/pages/AIPage';
import { AssistantPage } from '@/pages/AssistantPage';
import { AISessionPage } from '@/pages/AISessionPage';
import { TagsPage } from '@/pages/TagsPage';
import { TypesPage } from '@/pages/TypesPage';
import { SettingsPage } from '@/pages/SettingsPage';

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<Navigate to="/cards" replace />} />
          <Route path="/cards" element={<CardsPage />} />
          <Route path="/cards/:cardId" element={<CardsPage />} />
          <Route path="/ai" element={<AIPage />} />
          <Route path="/ai/assistant" element={<AssistantPage />} />
          <Route path="/ai/sessions/:sessionId" element={<AISessionPage />} />
          <Route path="/tags" element={<TagsPage />} />
          <Route path="/types" element={<TypesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/cards" replace />} />
        </Route>
      </Routes>
      <Toaster />
    </HashRouter>
  );
}
