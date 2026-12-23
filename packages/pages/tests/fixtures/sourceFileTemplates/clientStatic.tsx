import { Template, TemplateRenderProps } from "@yext/pages";
import Banner from "../components/Banner";
import Card from "../components/Card";
import PageLayout from "../components/PageLayout";
import "../index.css";
import { ExternalImage } from "../types/ExternalImage";

type ExternalImageRenderData = TemplateRenderProps & {
  externalImage: ExternalImage;
};

const Static: Template<ExternalImageRenderData> = ({ externalImage }) => {
  return (
    <>
      <PageLayout>
        <Banner name={"Turtlehead Tacos"} />
        <div className="centered-container">
          <div className="section space-y-14 px-10">
            <Card {...externalImage} />
          </div>
        </div>
      </PageLayout>
    </>
  );
};

export default Static;
