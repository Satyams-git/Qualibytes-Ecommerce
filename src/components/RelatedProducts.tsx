import fetchData from "@/lib/fetchDataFromApi";
import layoutSettings from "@/lib/layoutSettings";
import { rgx } from "@/lib/utils";
import ProductCard from "./cards/ProductCard";

type RelatedProductsProps = {
  category: string;
  shop_category: string;
};

const RelatedProducts = async ({
  category,
  shop_category,
}: RelatedProductsProps) => {
  let products: AllProduct[] = [];
  try {
    const res = await fetchData.get("/products", {
      shop_category,
      categories: category,
      limit: "5",
    });
    products = res.data?.products || [];
  } catch (error) {
    // "You may also like" is optional: never break the product page for it
    console.error("Related products could not be loaded");
  }
  const settings = layoutSettings?.[shop_category] || {
    productCardVariants: "style-1",
  };

  return (
    <>
      {products.map((product) => (
        <ProductCard
          product={product}
          variants={settings.productCardVariants}
          key={product._id}
        />
      ))}
    </>
  );
};

export default RelatedProducts;
