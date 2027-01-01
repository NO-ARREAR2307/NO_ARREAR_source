import { SkeletonText } from './Skeleton.jsx'

/** Shown while a page's code is downloading. */
function PageLoader() {
  return (
    <div className="container" role="status" aria-label="Loading page">
      <SkeletonText lines={5} />
    </div>
  )
}

export default PageLoader
