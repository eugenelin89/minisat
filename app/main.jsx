import {createRoot} from 'react-dom/client'
import Practice from './practice'
import PublicPage from './public-page'
import './globals.css'

const page=location.pathname.split('/').filter(Boolean)[1]
createRoot(document.getElementById('root')).render(page?<PublicPage page={page}/>:<Practice/>)
