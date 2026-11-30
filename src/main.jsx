import './styles.css'
import { ViteReactSSG } from 'vite-react-ssg'
import Layout from './components/Layout'
import Home from './routes/Home'
import Missions from './routes/Missions'
import Mission from './routes/Mission'
import Campaign from './routes/Campaign'
import Dossier from './routes/Dossier'
import Contact from './routes/Contact'
import DraftFight from './routes/DraftFight'
import Christmas, { ChristmasIndex } from './routes/Christmas'
import NotFound from './routes/NotFound'
import { missions } from './data/missions'
import { lists } from './data/lists'

export const routes = [
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <Home /> },
      { path: 'missions', element: <Missions /> },
      {
        path: 'missions/:slug',
        element: <Mission />,
        // Tells the prerenderer which concrete URLs to emit for this pattern.
        getStaticPaths: () => missions.map((m) => `/missions/${m.slug}`),
      },
      { path: 'campaign', element: <Campaign /> },
      { path: 'dossier', element: <Dossier /> },
      { path: 'contact', element: <Contact /> },
      // Unlisted: reached by invite link, deliberately kept out of the nav.
      { path: 'draft-fight', element: <DraftFight /> },
      // Unlisted and noindex: shared with family, not with recruiters.
      // One page per person, plus /christmas to pick between them.
      { path: 'christmas', element: <ChristmasIndex /> },
      {
        path: 'christmas/:person',
        element: <Christmas />,
        getStaticPaths: () => lists.map((l) => `/christmas/${l.slug}`),
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]

export const createRoot = ViteReactSSG({
  routes,
  basename: import.meta.env.BASE_URL,
})
