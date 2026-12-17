import { useEffect, useRef, useState } from 'react';
import Header from './components/Header.jsx';
import Footer from './components/Footer.jsx';
import Home from './views/Home.jsx';
import Loading from './views/Loading.jsx';
import Report from './views/Report.jsx';
import History from './views/History.jsx';
import Criteria from './views/Criteria.jsx';
import { startAnalysis, pollAnalysis } from './api.js';
import { saveReport, loadReport } from './history.js';
import { VIEW_TITLES } from './constants.js';

export default function App() {
  const [view, setView] = useState('home');
  const [job, setJob] = useState(null);
  const [steps, setSteps] = useState(null);
  const [jobError, setJobError] = useState(null);
  const [homeError, setHomeError] = useState(null);
  const [historyError, setHistoryError] = useState(null);
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState(false);
  const isFirstRender = useRef(true);

  useEffect(() => {
    document.title = VIEW_TITLES[view];
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    document.querySelector('main h1')?.focus();
  }, [view, jobError]);

  useEffect(() => {
    if (!job) return undefined;
    return pollAnalysis(
      job.id,
      (data) => {
        setSteps(data.steps);
        if (data.status === 'done') {
          saveReport(data.report);
          setReport(data.report);
          setView('report');
        } else if (data.status === 'failed') {
          setJobError(data.error?.message || 'Analiz sırasında bir hata oluştu.');
        }
      },
      (err) => setJobError(err.message),
    );
  }, [job]);

  const handleSubmit = async (url, target) => {
    setBusy(true);
    setHomeError(null);
    try {
      const id = await startAnalysis(url, target);
      setSteps(null);
      setJobError(null);
      setJob({ id, url, target });
      setView('loading');
    } catch (err) {
      setHomeError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const goHome = () => {
    setJob(null);
    setHomeError(null);
    setView('home');
  };

  const navigate = (target) => {
    setHistoryError(null);
    setView(target);
  };

  const openReport = (id) => {
    const stored = loadReport(id);
    if (!stored) {
      setHistoryError('Bu rapor artık kayıtlı değil.');
      return;
    }
    setReport(stored);
    setView('report');
  };

  return (
    <>
      <Header view={view} onHome={goHome} onNavigate={navigate} />
      <main className="site-main">
        <div className="container">
          {view === 'home' && <Home onSubmit={handleSubmit} onCriteria={() => navigate('criteria')} error={homeError} busy={busy} />}
          {view === 'loading' && (
            <Loading url={job?.url} target={job?.target} steps={steps} error={jobError} onHome={goHome} />
          )}
          {view === 'report' && report && <Report report={report} onCriteria={() => navigate('criteria')} onNew={goHome} />}
          {view === 'history' && <History onOpen={openReport} error={historyError} />}
          {view === 'criteria' && <Criteria />}
        </div>
      </main>
      <Footer />
    </>
  );
}
