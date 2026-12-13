import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import MissedSlice from './MissedSlice';
import Tex from './Tex';
import stats from './data/stats.json';

const Viewer = lazy(() => import('./Viewer'));

type ViewerStatus = 'loading' | 'ready' | 'error';

function ViewerLoadState({ overlay = false }: { overlay?: boolean }) {
  return (
    <div
      className={`viewer-load-state${overlay ? ' viewer-load-mask' : ''}`}
      role="status"
      aria-live="polite"
    >
      <span className="load-line" aria-hidden />
      <strong>Loading the scan</strong>
      <span>MRI, model segmentation, uncertainty and expert outline</span>
    </div>
  );
}

const GITHUB = 'https://github.com/sanjayvonk/BrainTumorSegmentation';

export default function App() {
  const [viewerRequested, setViewerRequested] = useState(false);
  const [viewerStatus, setViewerStatus] = useState<ViewerStatus>('loading');
  const viewerRequestedAt = useRef<number | null>(null);
  const pendingFocus = useRef<[number, number, number] | null>(null);
  const requestViewer = () => {
    if (viewerRequested) return;
    viewerRequestedAt.current = Date.now();
    setViewerStatus('loading');
    setViewerRequested(true);
  };
  const handleViewerLoad = useCallback((status: 'ready' | 'error') => {
    const elapsed = Date.now() - (viewerRequestedAt.current ?? Date.now());
    const delay = status === 'ready' ? Math.max(0, 700 - elapsed) : 0;
    window.setTimeout(() => {
      setViewerStatus(status);
      if (status === 'ready' && pendingFocus.current) {
        window.dispatchEvent(
          new CustomEvent('viewer:focus', {
            detail: { frac: pendingFocus.current },
          }),
        );
        pendingFocus.current = null;
      }
    }, delay);
  }, []);
  const showSliceInViewer = (frac: [number, number, number]) => {
    if (viewerStatus === 'ready') {
      window.dispatchEvent(new CustomEvent('viewer:focus', { detail: { frac } }));
      return;
    }
    pendingFocus.current = frac;
    requestViewer();
  };
  // The viewer loads by itself once the reader scrolls towards it.
  const viewerFigure = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = viewerFigure.current;
    if (!el || viewerRequested) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) requestViewer();
      },
      { rootMargin: '700px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  });

  return (
    <main className="paper">
      <header className="title-block">
        <h1>False Negative Control for Automated Tumour Segmentation</h1>
        <p className="author">
          Sanjay Vonk
          <br />
          Econometric Institute, Erasmus University Rotterdam
        </p>
        <p className="links">
          <a href={GITHUB} target="_blank" rel="noreferrer">
            Code
          </a>
        </p>
      </header>

      <section className="abstract">
        <h2>Abstract</h2>
        <p>
          Deep learning has significantly improved tumour segmentation in
          medical imaging, yet the deployment of black-box models in clinical
          practice is limited by uncontrolled diagnostic risks. While accuracy is
          of importance, clinical decision-making demands certainty to
          confidently confirm or rule out harmful diagnoses. This paper develops
          a framework to control the expected false negative rate of tumour
          segmentation systems with formal statistical guarantees through{' '}
          <i>Conformal Risk Control</i> and <i>Adaptive Conformal Prediction</i>.
          The net result is a method that offers improved interpretability and
          greater transparency, facilitating more informed clinical
          decision-making. Experiments on the BraTS2020 dataset, consisting of
          368 MRI scans demonstrate that this approach successfully controls the
          false negative rate under 5% for most cases, while highlighting the
          reliance on the baseline segmentation confidence. Ultimately, this
          work showcases the potential of conformal prediction to enhance trust
          and reliability in the application of black-box models in medical
          imaging.
        </p>
      </section>

      <figure id="viewer" ref={viewerFigure} className="wide-figure" aria-label="Interactive viewer">
        <div className="viewer-frame dark">
          {!viewerRequested ? (
            <ViewerLoadState />
          ) : (
            <Suspense fallback={<ViewerLoadState />}>
              <div className="viewer-load-wrap" aria-busy={viewerStatus === 'loading'}>
                <Viewer
                  displayMax={stats.display_max}
                  shape={stats.shape}
                  onInitialLoad={handleViewerLoad}
                />
                {viewerStatus === 'loading' && <ViewerLoadState overlay />}
              </div>
            </Suspense>
          )}
        </div>
        <figcaption className="figure-caption">
          The 3D MRI imaging tool developed for this project, showing a BraTS
          2020 scan with the baseline segmentation, the ground truth and an
          overlaid uncertainty mask to indicate regions of segmentation
          uncertainty.
        </figcaption>
      </figure>

      <h2>Introduction</h2>
      <p>
        Medical imaging plays a central role in modern diagnostics, with deep
        learning models now capable of achieving remarkable segmentation
        accuracy for tasks such as tumour detection. However, despite these
        advancements, the clinical adoption of such models remains hindered by
        their inability to provide reliable uncertainty estimates and formal
        guarantees on diagnostic risk. In high-stakes applications like tumour
        segmentation, the primary concern is not just accuracy but the
        assurance that no critical tumour regions go undetected.
      </p>
      <p>
        A solution to these concerns can be found in conformal prediction, a
        statistical framework that provides post hoc uncertainty quantification
        with finite-sample guarantees under relatively mild assumptions. Rather
        than focusing simply on coverage guarantees, this work focuses on
        controlling the false negative rate (FNR). This enables the creation of
        models that can provide formal statements of the type “the expected
        fraction of undetected tumour voxels missed by the uncertainty masks is
        no more than <Tex>{String.raw`\alpha`}</Tex>,” where <Tex>{String.raw`\alpha`}</Tex> is a user-selected threshold, such as 5%.
      </p>
      <p>
        The conformal calibration method operates as a wrapper for the baseline
        predictions, extending them into segmentation masks that also include
        uncertainty sets. One might think of these uncertainty sets as “safety
        margins” around the initially segmented tumour region, informed by the
        model’s internal confidence scores and a calibration procedure that
        aligns the expected FNR with a target bound. Through this mechanism,
        when the baseline model is extremely confident about a particular region
        being tumour or non-tumour, the conformal sets remain small. Conversely,
        for ambiguous regions, the conformal sets expand, indicating uncertainty
        and prompting clinicians to pay additional attention to those areas.
      </p>

      <h2>Method</h2>
      <p>
        A black-box segmentation model is trained to produce an initial mask.
        Its confidence scores take the form of per-voxel pseudo-probabilities
        summing to 1 across the possible classes. The conformal layer then interprets these
        confidence scores and seeks to adjust the segmentation in a way that
        ensures the chosen risk measure, here FNR, remains below the specified
        level <Tex>{String.raw`\alpha`}</Tex> in expectation. Following the Conformal Risk Control framework,
        one can select <Tex>{String.raw`\hat{\lambda}`}</Tex> from the calibration data such that
      </p>
      <Tex display>{String.raw`\mathbb{E}\left[\,L^{\mathrm{FNR}}_{n+1}\big(\hat{\lambda}\big)\right] \le \alpha`}</Tex>
      <p>
        where the expectation is taken over new samples. Intuitively, the
        calibration procedure collects confidence scores on the known data,
        analyses their distribution, and determines a threshold <Tex>{String.raw`\hat{\lambda}`}</Tex> that
        yields the empirical bound on FNR. Under mild assumptions that the
        calibration samples and new samples are exchangeable, we obtain a formal
        finite-sample guarantee on the expected false negative rate.
      </p>
      <p>
        It is important to note that our conformal prediction framework is
        largely model-agnostic. Any segmentation network capable of generating a
        confidence map for each voxel can be extended using our approach.
      </p>
      <p>
        The advantage of this voxel-level conformal approach is that it provides
        a natural “uncertainty map” across the entire scan. In effect, this
        approach merges the best of both worlds: a precise segmentation in
        regions where confidence is high and a modest but justifiable expansion
        in ambiguous areas to reduce the risk of excluding real tumour tissue.
      </p>

      <h2>Results</h2>
      <p>
        Typically, the conformal uncertainty sets slightly exceed the true
        tumour mask, introducing a layer of safety margin. This is an expected
        consequence of bounding the false negative rate. In cases where the
        baseline model was moderately uncertain, the conformal mechanism
        effectively expanded the segmentation boundary, thus capturing
        otherwise missed tumour voxels.
      </p>

      <MissedSlice counts={stats.missed_slice} onShowInViewer={showSliceInViewer} />

      <p>
        The places where the method failed were predominantly those where the
        baseline model had unwarranted high confidence in labelling a region as
        non-tumourous. Because the conformal expansion is triggered by model
        uncertainty, a miscalibrated or overly confident model may produce
        minimal expansions precisely where they are most necessary. This
        underscores the “garbage in, garbage out” principle: conformal
        prediction cannot correct large mistakes in the underlying model’s
        confidence distribution.
      </p>

      <h2>Discussion</h2>
      <p>
        In practice, controlling the FNR naturally increases the size of the
        uncertainty sets. Most medical imaging contexts can tolerate some degree
        of overestimation, since suspicious areas can be investigated through
        visual inspection. Nonetheless, an excessively inflated segmentation
        mask might be problematic, wasting time and resources. The threshold
        parameter <Tex>{String.raw`\alpha`}</Tex> can be adjusted to find an appropriate trade-off. Lower <Tex>{String.raw`\alpha`}</Tex>
        yields fewer false negatives but at the cost of a larger set size.
      </p>
      <p>
        Although the case study presented here focuses on tumour segmentation,
        the methodology is easily applicable to other domains in medical
        imaging where robust uncertainty quantification can be beneficial. In
        fact, any task for which a (black-box) model and a monotonic loss
        function is used may benefit from conformal risk control.
      </p>

      <h2>References</h2>
      <ol className="references">
        <li>
          Angelopoulos, A. N., Bates, S., Fisch, A., Lei, L., and Schuster, T.
          (2023). Conformal risk control.
        </li>
        <li>
          Bakas, S., Akbari, H., Sotiras, A., Bilello, M., Rozycki, M., Kirby,
          J. S., et al. (2017). Advancing the cancer genome atlas glioma MRI
          collections with expert segmentation labels and radiomic features.{' '}
          <i>Nature Scientific Data</i>, 4:170117.
        </li>
        <li>
          Menze, B. H., Jakab, A., Bauer, S., Kalpathy-Cramer, J., Farahani,
          K., Kirby, J., et al. (2015). The multimodal brain tumor image
          segmentation benchmark (BraTS).{' '}
          <i>IEEE Transactions on Medical Imaging</i>, 34(10):1993–2024.
        </li>
        <li>
          Rastislav (2023). 3D MRI brain tumor segmentation U-Net. Kaggle.
        </li>
        <li>
          Romano, Y., Sesia, M., and Candès, E. J. (2020). Classification with
          valid and adaptive coverage.
        </li>
      </ol>
    </main>
  );
}
